// Controllers that look like the ones in the visitor's hands. The headset names its controllers, best match first; the models come from the
// public set of the WebXR community. Fetched inside VR only. Whoever asks gets null when there is none, and keeps the simple controller.
import { Quaternion, SceneLoader, TransformNode, Vector3 } from "./babylon";

const SET = "https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles";
const LARGEST = 3e6; // bytes; some are 6 MB a hand

let list = null;
const getJson = async (path) => {
    const answer = await fetch(`${SET}/${path}`);
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer.json();
};

// Stops as soon as a model turns out to be too large.
async function getModel(path) {
    const answer = await fetch(`${SET}/${path}`);
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    const reader = answer.body.getReader();
    const parts = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return new File(parts, "controller.glb");
        size += value.length;
        if (size > LARGEST) { reader.cancel(); return null; }
        parts.push(value);
    }
}

export async function loadController(scene, source, layerMask) {
    const names = source.profiles.filter((name) => !name.startsWith("generic")); // the simple controller is as good as a generic one
    if (!names.length) return null;
    list = list || getJson("profilesList.json").catch((err) => { list = null; throw err; });
    const known = await list;
    const name = names.find((n) => known[n]);
    if (!name) return null;
    const { path } = known[name];
    const profile = await getJson(path);
    const layout = profile.layouts[source.handedness];
    if (!layout?.assetPath) return null;
    const file = await getModel(path.replace(/[^/]*$/, layout.assetPath));
    if (!file) return null;
    const { meshes, transformNodes } = await SceneLoader.ImportMeshAsync("", "", file, scene, null, ".glb");
    return new Controller(scene, meshes, transformNodes, layout, layerMask);
}

class Controller {
    constructor(scene, meshes, nodes, layout, layerMask) {
        // Files of this kind face the other way in this engine
        this.root = new TransformNode("controller", scene);
        this.root.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), Math.PI);
        meshes[0].parent = this.root;
        meshes.forEach((m) => Object.assign(m, { layerMask, isPickable: false, alwaysSelectAsActiveMesh: true }));
        const find = new Map([...nodes, ...meshes].map((n) => [n.name, n]));
        // What moves: a part, and where it is at rest and when pressed all the way
        this.moves = Object.values(layout.components).flatMap(({ gamepadIndices, visualResponses }) => Object.values(visualResponses || {})
            .filter((r) => r.valueNodeProperty === "transform")
            .map((r) => ({ kind: r.componentProperty, index: gamepadIndices[r.componentProperty], part: find.get(r.valueNodeName), min: find.get(r.minNodeName), max: find.get(r.maxNodeName) }))
            .filter((r) => r.index !== undefined && r.part && r.min?.rotationQuaternion && r.max?.rotationQuaternion));
        this.moves.forEach((r) => { r.part.rotationQuaternion = r.part.rotationQuaternion || new Quaternion(); r.at = -1; });
    }

    update(gamepad) {
        if (!gamepad) return;
        for (const r of this.moves) {
            const at = r.kind === "button" ? gamepad.buttons[r.index]?.value || 0 : ((gamepad.axes[r.index] || 0) + 1) / 2;
            if (Math.abs(at - r.at) < 0.005) continue;
            r.at = at;
            Vector3.LerpToRef(r.min.position, r.max.position, at, r.part.position);
            Quaternion.SlerpToRef(r.min.rotationQuaternion, r.max.rotationQuaternion, at, r.part.rotationQuaternion);
        }
    }

    dispose() { this.root.dispose(false, true); }
}
