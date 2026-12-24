import React, { Component } from "react";
import * as BABYLON from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { CharacterController } from "babylonjs-charactercontroller";
import axios from "axios";
import { joystickController } from "./joystickController";
import { AdvancedDynamicTexture } from "@babylonjs/gui";
import { planGallery } from "./galleryPlan";
import { GalleryRoom } from "./galleryRoom";

// Served by our own API and named by content: a changed file gets a new name.
const MEDIA_URL = "https://api.atitkharel.com.np/portfolio/atit/media/";
const PLAYER_FILE = "274d371011698274.glb"; // player_ak_anim.glb
const LIGHTING_FILE = "2d4b9a7f596eb50a.env"; // Studio_Softbox_2Umbrellas

class MainScene extends Component {
    constructor(props) {
        super(props);
        this.mainTitle = null;
        this.canvasRef = React.createRef();

        this.engine = null;
        this.scene = null;
        this.mainCamera = null;
        this.mapCamera = null;
        this.mapPlayer = null;
        this.characterController = null;

        // model/meshes
        this.room = null;
        this.player = null;
        this.loadingPercent = 0;
        this.progressMap = {};
        this.promiseArray = [];

        this.settings = {
            instructionMode: 1,
        }

        //joy stick
        this.UI = null;
    }

    loadingProgress(name, progress) {
        this.progressMap[name] = +progress;
        // calc precentage
        const sum = Object.keys(this.progressMap).reduce((prev, curr) => {
            return prev + this.progressMap[curr];
        }, 0);
        this.loadingPercent = Math.round(sum / Object.keys(this.progressMap).length);
        this.props.setLoadingPercent(this.loadingPercent);
        // console.log(`loading ${name}: ${progress}%`);
    }

    async componentDidMount() {
        this.engine = new BABYLON.Engine(this.canvasRef.current, true);
        this.scene = this.createScene();

        //initialize loader and models
        this.loadingProgress("playerModel", 0);
        this.loadingProgress("portfolioData", 0);
        await this.loadModels();

        await this.setupEnvironment();
        this.createCharacterController();

        this.UI = new joystickController(this.scene, this.canvasRef.current, this.engine);
        if (this.UI.playerUI) {
            this.createUI();
            this.UI.playerUI.layer.layerMask = 1;
        }

        this.engine.runRenderLoop(() => {
            let divFps = document.getElementsByClassName("fps")[0];
            divFps.innerHTML = this.engine.getFps().toFixed() + " fps";

            if (this.scene) {
                this.scene.render();

                // for minimap
                // this.mapPlayer.position.x = this.player.position.x;
                // this.mapPlayer.position.z = this.player.position.z;
                // this.mapPlayer.position.y = 6;

                // this.mapPlayer.rotation.y = this.player.rotation.y + Math.PI;

                this.mapCamera.target.x = this.player.position.x;
                this.mapCamera.target.z = this.player.position.z;
                this.mapCamera.target.y = 0;
            }
        });

        this.canvasRef.current.focus();
        if (window.location.hostname === 'localhost') window.__gallery = this; // for checks on a local build

        window.addEventListener("resize", this.onResize);

        Promise.all(this.promiseArray).then(() => {
            this.scene.executeWhenReady(() => {
                setTimeout(() => {
                    this.props.setLoading(false);

                    if (this.settings.instructionMode === 0) {
                        this.showInstructions();
                        this.characterController.pauseAnim();
                        this.characterController.stop();
                    }
                }, 1000);
            });
        });

        // this.optimizeScene(this.scene);
    }

    optimizeScene(scene, options) {
        options = new BABYLON.SceneOptimizerOptions()
        // options.addOptimization(new BABYLON.HardwareScalingOptimization(0, 1))
        var optimizer = new BABYLON.SceneOptimizer(scene, options)
        optimizer.start()
        BABYLON.SceneOptimizer.OptimizeAsync(scene, BABYLON.SceneOptimizerOptions.HighDegradationAllowed(),
            () => {
                console.log("[OPTIMIZER] Scene optimized");
            }, () => {
                console.log("[OPTIMIZER] Scene optimization unsuccessfull");
            });
        return optimizer
    }

    componentWillUnmount() {
        this.room?.dispose();
        window.removeEventListener("resize", this.onResize);
        this.engine.stopRenderLoop();
        this.engine.dispose();
    }

    createScene() {
        const scene = new BABYLON.Scene(this.engine);
        // new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 10, 0), scene);
        var light = new BABYLON.DirectionalLight("dir01", new BABYLON.Vector3(-1, -2, -1), scene);
        light.position = new BABYLON.Vector3(20, 40, 20);
        light.intensity = 1;

        var hdrTexture = BABYLON.CubeTexture.CreateFromPrefilteredData(MEDIA_URL + LIGHTING_FILE, scene);
        hdrTexture.name = "envTex";
        hdrTexture.gammaSpace = false;
        hdrTexture.setReflectionTextureMatrix(BABYLON.Matrix.RotationY(2.4));
        scene.environmentTexture = hdrTexture;

        // sky
        var skybox = BABYLON.MeshBuilder.CreateBox("skyBox", { size: 1000.0 }, scene);
        var skyboxMaterial = new BABYLON.PBRMaterial("skyBox", scene);
        skyboxMaterial.backFaceCulling = false;
        skyboxMaterial.reflectionTexture = hdrTexture.clone();
        skyboxMaterial.reflectionTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
        skyboxMaterial.microSurface = 1.0;
        skyboxMaterial.disableLighting = true;
        skyboxMaterial.twoSidedLighting = true;
        skyboxMaterial._environmentBRDFTexture = hdrTexture.clone();
        skyboxMaterial._environmentBRDFTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
        skyboxMaterial._environmentBRDFTexture.gammaSpace = false;
        skybox.material = skyboxMaterial;

        // scene.onPointerDown = (evt) => {
        //     if (evt.button === 0) this.engine.enterPointerlock();
        //     if (evt.button === 1) this.engine.exitPointerlock();
        // };

        const framesPerSecond = 60;
        const gravity = -9.81;
        scene.gravity = new BABYLON.Vector3(0, gravity / framesPerSecond, 0);
        scene.collisionsEnabled = true;

        // minimap camera
        this.mapCamera = new BABYLON.ArcRotateCamera("MapCamera", -Math.PI / 2, 0, 150, BABYLON.Vector3.Zero(), scene); // north is up
        this.mapCamera.layerMask = 2;
        this.placeMap();
        this.mapCamera.fov = 0.42;


        return scene;
    }

    // Bottom left; on touch screens top right, clear of the joystick.
    placeMap() {
        const { clientWidth, clientHeight } = this.canvasRef.current;
        const touch = window.matchMedia("(pointer: coarse)").matches;
        const side = touch ? 110 : 166;
        const [w, h] = [side / clientWidth, side / clientHeight];
        this.mapCamera.viewport = touch ? new BABYLON.Viewport(1 - w, 1 - h, w, h) : new BABYLON.Viewport(0, 0, w, h);
    }

    onResize = () => {
        this.engine.resize();
        this.placeMap();
    }

    async loadModels() {
        BABYLON.SceneLoader.ShowLoadingScreen = false;

        // load player model
        this.promiseArray.push(await BABYLON.SceneLoader.ImportMeshAsync("", MEDIA_URL, PLAYER_FILE, this.scene, (evt) => {
            // onProgress
            var loadedPercent = 0;
            if (evt.lengthComputable) {
                loadedPercent = (evt.loaded * 100 / evt.total).toFixed();
            } else {
                var dlCount = evt.loaded / (1024 * 1024);
                loadedPercent = Math.floor(dlCount * 100.0) / 100.0;
            }
            this.loadingProgress("playerModel", loadedPercent);
        }).then((result) => {
            this.player = result.meshes[0];
            this.player.skeleton = result.skeletons[0];

            // since the model is glb
            let animationGroups = result.animationGroups;
            let agMap = {};
            animationGroups.forEach((ag) => {
                agMap[ag.name] = ag;
            });
            this.player.animationGroups = agMap;
            this.player.rotation = this.player.rotationQuaternion.toEulerAngles();
            this.player.rotationQuaternion = null;
        }));
    }

    async setupEnvironment() {
        const data = await this.getPortfolioData();
        // The signs are drawn on canvases, which do not wait for a web font
        if (document.fonts) await Promise.race([document.fonts.load("600 40px Italiana"), new Promise((done) => setTimeout(done, 1500))]).catch(() => { });

        this.room = new GalleryRoom(this.scene, planGallery(data), {
            onOpen: (item) => this.props.handleOpenGModal(item),
            isMobile: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent),
        });
        await this.room.load((percent) => this.loadingProgress("portfolioData", percent));
    }

    createUI() {
        let isLeftJoystickActive = false;
        let pointer = null;

        // for left joystick
        this.UI.leftJoystickTouchArea.onPointerDownObservable.add((coordinates, state) => {
            isLeftJoystickActive = true;
            pointer = state.userInfo.event.pointerId;
            this.UI.joystickStartX = (coordinates.x - this.UI.leftJoystickTouchArea._currentMeasure.width * 0.5) - this.UI.LsideJoystickOffset;
            this.UI.joystickStartY = (this.UI.playerUI.getBaseSize().height - coordinates.y - this.UI.leftJoystickTouchArea._currentMeasure.height * 0.5) - this.UI.LbottomJoystickOffset;
            this.UI.leftPuck.floatLeft = this.UI.joystickStartX;
            this.UI.leftPuck.floatTop = this.UI.joystickStartY * -1;
            this.UI.leftPuck.left = this.UI.leftPuck.floatLeft;
            this.UI.leftPuck.top = this.UI.leftPuck.floatTop;
            this.UI.leftJoystickTouchArea.alpha = 1;
        });

        this.UI.leftJoystickTouchArea.onPointerUpObservable.add((coordinates) => {
            isLeftJoystickActive = false;
            pointer = null;
            this.UI.joystickStartX = 0;
            this.UI.joystickStartY = 0;
            this.UI.leftPuck.left = 0;
            this.UI.leftPuck.top = 0;
            this.UI.leftJoystickTouchArea.alpha = 0.4;
        });

        this.UI.leftJoystickTouchArea.onPointerMoveObservable.add((coordinates) => {
            if (isLeftJoystickActive) {
                this.UI.joystickStartX = (coordinates.x - this.UI.leftJoystickTouchArea._currentMeasure.width * 0.5) - this.UI.LsideJoystickOffset;
                this.UI.joystickStartY = (this.UI.playerUI.getBaseSize().height - coordinates.y - this.UI.leftJoystickTouchArea._currentMeasure.height * 0.5) - this.UI.LbottomJoystickOffset;
                this.UI.leftPuck.floatLeft = this.UI.joystickStartX;
                this.UI.leftPuck.floatTop = this.UI.joystickStartY * -1;
                this.UI.leftPuck.left = this.UI.leftPuck.floatLeft;
                this.UI.leftPuck.top = this.UI.leftPuck.floatTop;
            }
        });

        this.UI.rightPuck.onPointerDownObservable.add((coordinates) => {
            this.UI.rightPuck.alpha = 2;
            this.characterController.jump((true));
        });

        this.UI.rightPuck.onPointerUpObservable.add((coordinates) => {
            this.UI.rightPuck.alpha = 1;
            this.characterController.jump((false));
        });

        // enables touch detection outside of the joystickTouchArea
        this.scene.onPointerMove = (event) => {
            const coordinates = {
                x: event.clientX,
                y: event.clientY
            };

            if (isLeftJoystickActive && pointer === event.pointerId) {
                this.UI.joystickStartX = (coordinates.x - this.UI.leftJoystickTouchArea._currentMeasure.width * 0.5) - this.UI.LsideJoystickOffset;
                this.UI.joystickStartY = (this.UI.playerUI.getBaseSize().height - coordinates.y - this.UI.leftJoystickTouchArea._currentMeasure.height * 0.5) - this.UI.LbottomJoystickOffset;

                // distance from the center of the leftJoystickTouchArea to the new position
                const distance = Math.sqrt(
                    Math.pow(this.UI.joystickStartX, 2) + Math.pow(this.UI.joystickStartY, 2)
                );

                // maximum distance from the center to stay inside the circle
                const maxDistance = this.UI.leftJoystickTouchArea._currentMeasure.width * 0.5;

                // values back to the circle boundary
                if (distance > maxDistance) {
                    const scaleFactor = maxDistance / distance;
                    this.UI.joystickStartX *= scaleFactor;
                    this.UI.joystickStartY *= scaleFactor;
                }

                // leftPuck position update
                this.UI.leftPuck.floatLeft = this.UI.joystickStartX;
                this.UI.leftPuck.floatTop = this.UI.joystickStartY * -1;
                this.UI.leftPuck.left = this.UI.leftPuck.floatLeft;
                this.UI.leftPuck.top = this.UI.leftPuck.floatTop;
            }
        };

        // check joystick position every frame and update camera rotation or movement
        this.scene.onBeforeRenderObservable.add(() => {
            if (isLeftJoystickActive) {
                checkMoveControl(this.UI.joystickStartX, this.UI.joystickStartY);
            } else {
                checkMoveControl(0, 0);
            }
        });

        const checkMoveControl = (x, y) => {
            const angle = Math.atan2(y, x);

            if (x === 0 && y === 0) {
                this.characterController.walk((false));
                this.characterController.walkBack((false));
                this.characterController.turnLeft((false));
                this.characterController.turnRight((false));
            } else {
                // Use the angle to determine the movement direction
                this.UI.joystickLXangle = Math.cos(angle);
                this.UI.joystickLYangle = Math.sin(angle);

                //check 8 angles and set this.characterController
                if (this.UI.joystickLXangle > 0.5) {
                    this.characterController.turnRight(true);
                    this.characterController.turnLeft(false);

                    if (this.UI.joystickLYangle > 0.5) {
                        this.characterController.walk(true);
                        this.characterController.walkBack(false);
                    } else if (this.UI.joystickLYangle < -0.5) {
                        this.characterController.walk(false);
                        this.characterController.walkBack(true);
                    } else {
                        this.characterController.walk(false);
                        this.characterController.walkBack(false);
                    }
                } else if (this.UI.joystickLXangle < -0.5) {
                    this.characterController.turnLeft(true);
                    this.characterController.turnRight(false);

                    if (this.UI.joystickLYangle > 0.5) {
                        this.characterController.walk(true);
                        this.characterController.walkBack(false);
                    } else if (this.UI.joystickLYangle < -0.5) {
                        this.characterController.walk(false);
                        this.characterController.walkBack(true);
                    } else {
                        this.characterController.walk(false);
                        this.characterController.walkBack(false);
                    }
                } else {
                    this.characterController.turnLeft(false);
                    this.characterController.turnRight(false);

                    if (this.UI.joystickLYangle > 0.5) {
                        this.characterController.walk(true);
                        this.characterController.walkBack(false);
                    } else if (this.UI.joystickLYangle < -0.5) {
                        this.characterController.walk(false);
                        this.characterController.walkBack(true);
                    } else {
                        this.characterController.walk(false);
                        this.characterController.walkBack(false);
                    }
                }
            }
        }
    }

    createCharacterController() {
        try {
            this.player.skeleton.enableBlending(0.1);
            this.player.scaling.scaleInPlace(2);
            //if the skeleton does not have any animation ranges then set them as below
            // this.setAnimationRanges(this.player.skeleton);

            // var sm = this.player.material;
            // if (sm.diffuseTexture != null) {
            //     sm.backFaceCulling = true;
            //     sm.ambientColor = new BABYLON.Color3(1, 1, 1);
            // }

            this.player.position = this.room.spawn;
            this.player.checkCollisions = true;
            this.player.ellipsoid = new BABYLON.Vector3(0.5, 1, 0.5);
            this.player.ellipsoidOffset = new BABYLON.Vector3(0, 1, 0);
            this.player.getChildMeshes().forEach((mesh) => {
                mesh.layerMask = 1;
            });

            //rotate the camera behind the player
            this.player.rotation.y = Math.PI; // the model's back is to the camera, looking north into the gallery
            var alpha = -Math.PI / 2;
            var beta = Math.PI / 1.8;
            var target = new BABYLON.Vector3(this.player.position.x, this.player.position.y + 3.5, this.player.position.z);

            this.mainCamera = new BABYLON.ArcRotateCamera("ArcRotateCamera", alpha, beta, 5, target, this.scene);
            this.mainCamera.layerMask = 1;
            this.scene.activeCameras = [];
            this.scene.activeCameras.push(this.mainCamera);
            this.scene.activeCameras.push(this.mapCamera);

            this.scene.cameraToUseForPointers = this.mainCamera;

            // minimap player
            this.mapPlayer = BABYLON.MeshBuilder.CreateCylinder("MapPlayer", { diameter: 1, diameterTop: 0, height: 1.6 }, this.scene);
            this.mapPlayer.rotation.x = Math.PI / 2;
            this.mapPlayer.material = new BABYLON.StandardMaterial("MapPlayerMaterial", this.scene);
            this.mapPlayer.material.diffuseColor = new BABYLON.Color3(0, 0.84, 1);
            this.mapPlayer.material.specularColor = new BABYLON.Color3(0, 0.84, 1);
            this.mapPlayer.material.emissiveColor = new BABYLON.Color3(0, 0.84, 1);
            this.mapPlayer.layerMask = 2;
            this.mapPlayer.parent = this.player;
            this.mapPlayer.position = new BABYLON.Vector3(0, 2, 0.5);

            //standard camera setting
            this.mainCamera.wheelPrecision = 15;
            this.mainCamera.checkCollisions = true;
            //make sure the keyboard keys controlling camera are different from those controlling player
            //here we will not use any keyboard keys to control camera
            this.mainCamera.keysLeft = [];
            this.mainCamera.keysRight = [];
            this.mainCamera.keysUp = [];
            this.mainCamera.keysDown = [];
            //how close can the camera come to player
            this.mainCamera.lowerRadiusLimit = 2;
            //how far can the camera go from the player
            this.mainCamera.upperRadiusLimit = 8;
            this.mainCamera.radius = 8;

            this.mainCamera.attachControl();

            this.characterController = new CharacterController(this.player, this.mainCamera, this.scene, this.player.animationGroups);
            this.characterController.setFaceForward(true);
            this.characterController.setMode(0);
            this.characterController.setTurnSpeed(45);
            this.characterController.setTurningOff(true);
            //below makes the controller point the camera at the player head which is approximately where the eyes are
            this.characterController.setCameraTarget(new BABYLON.Vector3(0, 3.5, 0));

            //if the camera comes close to the player we want to enter first person mode.
            this.characterController.setNoFirstPerson(true);
            //the height of steps which the player can climb
            this.characterController.setStepOffset(0.4);
            //the minimum and maximum slope the player can go up
            //between the two the player will start sliding down if it stops
            this.characterController.setSlopeLimit(30, 60);
            // this.characterController.setGravity(this.scene.gravity.y);
            this.characterController.setJumpSpeed(4);  //default 6 m/s
            this.characterController.setWalkSpeed(5.5); //default 3 m/s
            this.characterController.setRunSpeed(11);
            // this.characterController.setRightFastSpeed(10); //default 3 m/s
            // this.characterController.setLeftFastSpeed(10); //default 3 m/s
            // this.characterController.setBackFastSpeed(10); //default 3 m/s

            // set
            // - which animation range should be used for which player animation
            // - rate at which to play that animation range
            // - wether the animation range should be looped
            // use this if name, rate or looping is different from default
            // this.characterController.setRunJumpAnim(this.player.animationGroups["runJump"], 0.95, true);
            // this.characterController.setIdleAnim("idle", 1, true);
            // this.characterController.setTurnLeftAnim("turnLeft", 0.5, true);
            // this.characterController.setTurnRightAnim("turnRight", 0.5, true);
            // this.characterController.setWalkBackAnim("walkBack", 0.5, true);
            // this.characterController.setIdleJumpAnim("idleJump", 0.5, false);
            // this.characterController.setRunJumpAnim("runJump", 0.6, false);
            // this.characterController.setFallAnim("fall", 2, false);
            // this.characterController.setSlideBackAnim("slideBack", 1, false);
            // this.characterController.setStrafeLeftAnim("strafeLeft", 0.5, true);
            // this.characterController.setStrafeRightAnim("strafeRight", 0.5, true);
            // this.characterController.setWalkAnim("walk", 0.5, true);
            // this.characterController.setRunAnim("run", 1, true);


            // let walkSound = new BABYLON.Sound(
            //     "walk",
            //     "./sounds/footstep_carpet_000.ogg",
            //     this.scene,
            //     () => {
            //         this.characterController.setSound(walkSound);
            //     },
            //     { loop: false }
            // );

            var ua = window.navigator.userAgent;
            var isIE = /MSIE|Trident/.test(ua);
            if (isIE) {
                //IE specific code goes here
                this.characterController.setJumpKey("spacebar");
            }

            this.characterController.setCameraElasticity(true);
            // this.characterController.makeObstructionInvisible(true);
            this.characterController.start();
        }
        catch (err) {
            console.log(err);
        }
    }

    showInstructions() {
        let instructionClosed = false;
        let waved = false;
        let pointed = false;

        this.scene.onBeforeRenderObservable.add(() => {
            if (this.player.animationGroups) {
                if (!instructionClosed) {
                    if (!waved) {
                        this.player.animationGroups["waveHello"].play();
                        this.player.animationGroups["waveHello"].onAnimationEndObservable.add(() => {
                            waved = true;
                        });
                    } else if (!pointed) {
                        this.player.animationGroups["pointUp"].play();
                        this.player.animationGroups["pointUp"].onAnimationEndObservable.add(() => {
                            pointed = true;
                        });
                    }
                }
            }
        });

        //instruction panel mesh
        let instructionPanel = BABYLON.MeshBuilder.CreatePlane("instructionPanel", { width: 6, height: 5 }, this.scene);
        // instructionPanel.parent = this.player;
        instructionPanel.position = new BABYLON.Vector3(this.player.position.x, this.player.position.y + 5, this.player.position.z);
        instructionPanel.checkCollisions = false;
        instructionPanel.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;

        const instructionPanelData = require("./instructionPanel.json");
        let instructionTexture = AdvancedDynamicTexture.CreateForMesh(instructionPanel, 600, 500, false);
        instructionTexture.name = 'instructionTexture';
        instructionTexture.parseSerializedObject(instructionPanelData, true);

        let confirmButton = instructionTexture.getControlByName('button-bjs');
        confirmButton.onPointerClickObservable.add(() => {
            instructionClosed = true;
            instructionPanel.dispose();
            instructionTexture.dispose();
            this.characterController.start();
            this.characterController.resumeAnim()
            waved = false;
            pointed = false;

            const targetAlpha = Math.PI / 2 - this.player.rotation.y;
            const targetBeta = Math.PI / 2;
            const targetRadius = 5;

            // animate
            BABYLON.Animation.CreateAndStartAnimation(
                "cameraAnimation",
                this.mainCamera,
                "alpha",
                60,
                100,
                this.mainCamera.alpha,
                targetAlpha,
                0,
                new BABYLON.ExponentialEase(2).setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEOUT)
            );

            BABYLON.Animation.CreateAndStartAnimation(
                "cameraAnimation",
                this.mainCamera,
                "beta",
                60,
                100,
                this.mainCamera.beta,
                targetBeta,
                0,
                new BABYLON.ExponentialEase(2).setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEOUT)
            );

            BABYLON.Animation.CreateAndStartAnimation(
                "cameraAnimation",
                this.mainCamera,
                "radius",
                60,
                100,
                this.mainCamera.radius,
                targetRadius,
                0,
                new BABYLON.ExponentialEase(2).setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEOUT)
            );
        });
    }

    async getPortfolioData() {
        const result = await axios.get('https://api.atitkharel.com.np/portfolio/atit/full');
        // const result = { data: null };
        // result.data = require("./atit.json");
        this.mainTitle = result.data.title;
        this.props.setPageTitle(this.mainTitle);
        // Awards and the featured list are missing when the API runs without its database
        return { portfolio: result.data.portfolio || [], awards: result.data.awards || [], featured: result.data.featured || [] };
    }

    render() {
        return (
            <>
                <canvas ref={this.canvasRef}
                    id="renderCanvas"
                    style={{ width: '100%', height: '100vh', display: 'block' }}
                />
            </>
        )
    }
}

export default MainScene;