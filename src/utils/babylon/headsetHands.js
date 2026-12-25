// Bare hands, drawn from the joints the headset tracks: a ball for each joint and a bar for each bone, all copies of two small meshes.
import { CreateBox, CreateSphere, Quaternion, TransformNode, Vector3 } from "./babylon";

const FINGERS = ["thumb", "index-finger", "middle-finger", "ring-finger", "pinky-finger"];
const BONES = FINGERS.flatMap((finger) => {
    const joints = ["metacarpal", "phalanx-proximal", ...(finger === "thumb" ? [] : ["phalanx-intermediate"]), "phalanx-distal", "tip"].map((j) => `${finger}-${j}`);
    return joints.map((joint, i) => [i ? joints[i - 1] : "wrist", joint]);
});

const way = new Vector3(); // used again for every bone

export class HandModel {
    constructor(scene, material, layerMask) {
        this.root = new TransformNode("hand", scene);
        const first = (mesh) => { Object.assign(mesh, { material, layerMask, isPickable: false, alwaysSelectAsActiveMesh: true, parent: this.root }); mesh.isVisible = false; return mesh; };
        const ball = first(CreateSphere("joint", { diameter: 2, segments: 6 }, scene));
        const bar = first(CreateBox("bone", { size: 1 }, scene));
        const copy = (mesh) => { const c = mesh.createInstance(mesh.name); c.parent = this.root; c.isPickable = false; c.alwaysSelectAsActiveMesh = true; return c; };
        this.joints = new Map(["wrist", ...BONES.map(([, end]) => end)].map((name) => [name, copy(ball)]));
        this.bones = BONES.map(([start, end]) => { const mesh = copy(bar); mesh.rotationQuaternion = new Quaternion(); return { start, end, mesh }; });
        this.root.setEnabled(false);
    }

    update(frame, hand, space) {
        for (const [name, mesh] of this.joints) {
            const joint = hand.get(name);
            const pose = joint && frame.getJointPose(joint, space);
            if (!pose) { this.root.setEnabled(false); return; }
            const { x, y, z } = pose.transform.position;
            mesh.position.set(x, y, -z);
            mesh.scaling.setAll((pose.radius || 0.008) * 0.9);
        }
        for (const { start, end, mesh } of this.bones) {
            const [a, b] = [this.joints.get(start), this.joints.get(end)];
            b.position.subtractToRef(a.position, way);
            const length = way.length();
            if (length < 1e-4) continue;
            Vector3.CenterToRef(a.position, b.position, mesh.position);
            mesh.scaling.set(b.scaling.x * 1.5, b.scaling.x * 1.5, length);
            const flat = Math.hypot(way.x, way.z);
            Quaternion.RotationYawPitchRollToRef(Math.atan2(way.x, way.z), Math.atan2(-way.y, flat), 0, mesh.rotationQuaternion);
        }
        this.root.setEnabled(true);
    }

    hide() { this.root.setEnabled(false); }
}
