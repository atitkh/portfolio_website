import React, { Component } from "react";
import axios from "axios";
import { Camera, Color3, Color4, CreateCylinder, CubeTexture, DirectionalLight, Engine, FreeCamera, Matrix, Scene, SceneLoader, StandardMaterial, Vector3, Viewport } from "./babylon";
import { blocksOf, entranceOf, planGallery } from "./galleryPlan";
import { GalleryRoom, MAIN, MAP, SCALE } from "./galleryRoom";
import { Visitor } from "./visitor";
import VrHud from "./VrHud";

// Served by our own API and named by content: a changed file gets a new name.
const MEDIA_URL = "https://api.atitkharel.com.np/portfolio/atit/media/";
const PLAYER_FILE = "274d371011698274.glb"; // player_ak_anim.glb
const LIGHTING_FILE = "2d4b9a7f596eb50a.env"; // Studio_Softbox_2Umbrellas
const MAP_METRES = 46; // what the minimap shows across

const touch = () => window.matchMedia("(pointer: coarse)").matches;

class MainScene extends Component {
    canvasRef = React.createRef();
    fpsRef = React.createRef();
    progress = { playerModel: 0, portfolioData: 0 };
    state = { near: null, rooms: [], ready: false, failed: null, fade: false, headset: false };

    async componentDidMount() {
        try {
            await this.start();
        } catch (err) {
            if (this.gone) return;
            console.error(err);
            this.setState({ failed: "The gallery could not be started here. Your browser may have 3D graphics switched off." });
            this.props.setLoading(false);
        }
    }

    loading(name, percent) {
        this.progress[name] = +percent;
        const all = Object.values(this.progress);
        this.props.setLoadingPercent(Math.round(all.reduce((a, b) => a + b, 0) / all.length));
    }

    async start() {
        const canvas = this.canvasRef.current;
        this.engine = new Engine(canvas, true, { stencil: false, powerPreference: "high-performance" });
        // Sharp on fine screens, within reason. Lowered later if the device cannot keep up.
        this.sharpness = Math.min(window.devicePixelRatio || 1, touch() ? 1.6 : 2);
        this.engine.setHardwareScalingLevel(1 / this.sharpness);
        this.scene = this.createScene();
        window.addEventListener("resize", this.onResize);

        // Everything is asked for at once; the slowest one decides, not the sum.
        const [data, avatar] = await Promise.all([this.getPortfolioData(), this.loadAvatar(), this.loadFont()]);
        if (this.gone) return;

        this.plan = planGallery(data);
        this.room = new GalleryRoom(this.scene, this.plan, { onOpen: this.open, isMobile: touch() });
        this.visitor = new Visitor(this.scene, canvas, avatar.meshes[0], avatar.animationGroups, this.plan, blocksOf(this.plan), {
            onNear: (entry) => this.setState({ near: entry }), onOpen: this.open, layerMask: MAIN, shadow: this.room.mat.shadow,
        });
        this.visitor.goTo(this.plan.spawn);
        this.visitor.pause(true); // until the doors open
        this.createMap();
        this.scene.activeCameras = [this.visitor.camera, this.mapCamera];
        this.scene.cameraToUseForPointers = this.visitor.camera;
        this.onResize();
        if (window.location.hostname === "localhost") window.__gallery = this; // for checks on a local build

        await this.room.load((percent) => this.loading("portfolioData", percent));
        if (this.gone) return;
        this.engine.runRenderLoop(this.frame);
        await this.scene.whenReadyAsync();
        if (this.gone) return;
        this.setState({ ready: true, rooms: this.plan.rooms.map((r) => ({ key: r.key, name: r.name || "Main hall" })) });
        this.visitor.pause(Boolean(this.props.paused));
        this.props.setLoading(false);
        canvas.focus();
        this.findHeadset().catch((err) => console.warn(err));
    }

    // Its code is fetched beforehand: a headset only opens straight from a click.
    async findHeadset() {
        if (!navigator.xr || !(await navigator.xr.isSessionSupported?.("immersive-vr"))) return;
        const { Headset } = await import("./headset");
        const headset = this.gone ? null : await Headset.create(this.scene, { plan: this.plan, walker: this.visitor.walker, layerMask: MAIN, onLeave: this.leaveHeadset });
        if (this.gone) headset?.dispose();
        if (!headset || this.gone) return;
        this.headset = headset;
        this.setState({ headset: true });
    }

    enterHeadset = async () => {
        if (this.inHeadset) return;
        this.inHeadset = true;
        const { visitor, scene } = this;
        const { x, z } = visitor.walker.at;
        visitor.pause(true);
        visitor.show(false);
        this.room.reflections(false);
        // One starts where the avatar stands, looking the same way.
        visitor.camera.position.set(x * SCALE, 0, z * SCALE);
        visitor.camera.rotation.set(0, visitor.yaw, 0);
        scene.activeCameras = null;
        scene.activeCamera = visitor.camera;
        try {
            await this.headset.enter();
        } catch (err) {
            console.warn(err);
            this.leaveHeadset({ x, z, facing: visitor.yaw });
        }
    };

    leaveHeadset = (place, entry) => {
        if (this.gone) return;
        this.inHeadset = false;
        this.room.reflections(true);
        this.visitor.show(true);
        this.visitor.goTo(place);
        this.scene.activeCameras = [this.visitor.camera, this.mapCamera];
        this.visitor.pause(Boolean(this.props.paused));
        this.onResize();
        if (entry) this.open(entry); // its links were asked for
    };

    frame = () => {
        if (this.inHeadset) {
            this.headset.update(this.engine.getDeltaTime() / 1000);
            this.scene.render();
            return;
        }
        if (document.hidden) return;
        const seconds = this.engine.getDeltaTime() / 1000;
        // Behind an open entry the room stands still; no need to keep the graphics card busy.
        if (this.props.paused && this.drawnPaused > 2) return;
        this.drawnPaused = this.props.paused ? (this.drawnPaused || 0) + 1 : 0;
        if (!this.visitor.paused) this.visitor.update(seconds);
        const { x, z } = this.visitor.walker.at;
        this.mapCamera.position.set(x * SCALE, 200, z * SCALE);
        this.arrow.position.set(x * SCALE, 60, z * SCALE);
        this.arrow.rotation.y = this.visitor.facing;
        this.scene.render();
        this.keepSmooth(seconds);
        if (this.fpsRef.current) this.fpsRef.current.textContent = `${this.engine.getFps().toFixed()} fps`;
    };

    // Fewer pixels when a device stays under 45 frames a second for a while.
    keepSmooth(seconds) {
        this.slow = this.engine.getFps() < 45 ? (this.slow || 0) + seconds : 0;
        if (this.slow < 3 || this.sharpness <= 0.8) return;
        this.slow = -2;
        this.sharpness = Math.max(0.8, this.sharpness * 0.8);
        this.engine.setHardwareScalingLevel(1 / this.sharpness);
    }

    componentDidUpdate(before) {
        if (before.paused !== this.props.paused && this.visitor && this.state.ready) {
            this.visitor.pause(this.props.paused);
            if (!this.props.paused) this.canvasRef.current.focus();
        }
    }

    componentWillUnmount() {
        this.gone = true;
        clearTimeout(this.jump);
        window.removeEventListener("resize", this.onResize);
        this.headset?.dispose();
        this.visitor?.dispose();
        this.room?.dispose();
        this.engine?.stopRenderLoop();
        this.scene?.dispose();
        this.engine?.dispose();
    }

    open = (entry) => {
        this.visitor.letGo();
        this.props.handleOpenGModal(entry);
    };

    // A short fade hides the jump.
    visit = (key) => {
        const room = this.plan.rooms.find((r) => r.key === key);
        if (!room) return;
        this.setState({ fade: true });
        clearTimeout(this.jump); // a second choice replaces the first
        this.jump = setTimeout(() => {
            this.visitor.goTo(entranceOf(this.plan, room));
            this.setState({ fade: false });
            this.canvasRef.current.focus();
        }, 220);
    };

    onResize = () => {
        this.engine.resize();
        this.visitor?.fit();
        this.placeMap();
    };

    createScene() {
        const scene = new Scene(this.engine);
        scene.clearColor = new Color4(0.08, 0.08, 0.1, 1);
        scene.skipFrustumClipping = false;
        // Only the avatar, metal and furniture are lit; the rooms carry their own light.
        const light = new DirectionalLight("sun", new Vector3(-0.5, -1, 0.6), scene);
        light.intensity = 1.4;
        const reflections = CubeTexture.CreateFromPrefilteredData(MEDIA_URL + LIGHTING_FILE, scene);
        reflections.setReflectionTextureMatrix(Matrix.RotationY(2.4));
        scene.environmentTexture = reflections;
        scene.environmentIntensity = 0.9;
        return scene;
    }

    async loadAvatar() {
        const model = await SceneLoader.ImportMeshAsync("", MEDIA_URL, PLAYER_FILE, this.scene, (e) => this.loading("playerModel", e.lengthComputable ? Math.min(100, (e.loaded * 100) / e.total) : 50));
        model.animationGroups.forEach((g) => g.stop());
        this.loading("playerModel", 100);
        return model;
    }

    // The signs are drawn on canvases, which do not wait for a web font.
    loadFont() {
        if (!document.fonts) return null;
        return Promise.race([document.fonts.load("600 40px Italiana"), new Promise((done) => setTimeout(done, 1500))]).catch(() => null);
    }

    createMap() {
        this.mapCamera = new FreeCamera("map", new Vector3(0, 200, 0), this.scene);
        this.mapCamera.rotation.x = Math.PI / 2; // north is up
        this.mapCamera.mode = Camera.ORTHOGRAPHIC_CAMERA;
        this.mapCamera.layerMask = MAP;
        const half = (MAP_METRES * SCALE) / 2;
        Object.assign(this.mapCamera, { orthoLeft: -half, orthoRight: half, orthoTop: half, orthoBottom: -half, minZ: 1, maxZ: 400 });
        this.arrow = CreateCylinder("arrow", { diameter: 2.7 * SCALE, diameterTop: 0, height: 4 * SCALE, tessellation: 3 }, this.scene);
        this.arrow.rotation.x = Math.PI / 2;
        this.arrow.scaling.z = 0.2;
        this.arrow.layerMask = MAP;
        this.arrow.isPickable = false;
        const m = new StandardMaterial("arrow", this.scene);
        m.disableLighting = true;
        m.emissiveColor = Color3.FromHexString("#00d6ff");
        this.arrow.material = m;
    }

    // Bottom left; on touch screens top right, clear of the joystick.
    placeMap() {
        if (!this.mapCamera) return;
        const { clientWidth, clientHeight } = this.canvasRef.current;
        if (!clientWidth || !clientHeight) return;
        const side = touch() ? 112 : 168;
        const [w, h] = [side / clientWidth, side / clientHeight];
        const [mx, my] = [12 / clientWidth, 12 / clientHeight];
        this.mapCamera.viewport = touch() ? new Viewport(1 - w - mx, 1 - h - my, w, h) : new Viewport(mx, my, w, h);
    }

    async getPortfolioData() {
        const { data } = await axios.get("https://api.atitkharel.com.np/portfolio/atit/full");
        this.props.setPageTitle(data.title);
        // Awards and the featured list are missing when the API runs without its database
        return { portfolio: data.portfolio || [], awards: data.awards || [], featured: data.featured || [] };
    }

    render() {
        const { near, rooms, ready, failed, fade, headset } = this.state;
        return (
            <>
                <canvas ref={this.canvasRef} id="renderCanvas" tabIndex={0} aria-label="3D gallery of the portfolio"
                    style={{ display: 'block', background: '#14141a', touchAction: 'none', outline: 'none', cursor: 'grab' }} />
                {new URLSearchParams(window.location.search).has("fps") && <div className='fps' ref={this.fpsRef} />}
                {failed && <div className='vr_failed'><p>{failed}</p><a href='/'>See the portfolio as a page</a></div>}
                <div className='vr_fade' style={{ opacity: fade ? 1 : 0 }} />
                {ready && !this.props.paused && (
                    <VrHud near={near} rooms={rooms} touch={touch()} onOpen={this.open} onVisit={this.visit} onHeadset={headset ? this.enterHeadset : null}
                        onStick={(x, y) => { this.visitor.stick = { x, y }; }} onJump={() => this.visitor.jump()} />
                )}
            </>
        );
    }
}

export default MainScene;
