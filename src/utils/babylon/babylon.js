// The parts of Babylon the gallery uses, one by one: importing the whole package would put all of it in the download.
export { Engine } from "@babylonjs/core/Engines/engine";
export { Scene } from "@babylonjs/core/scene";
export { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
export { Camera } from "@babylonjs/core/Cameras/camera";
export { Viewport } from "@babylonjs/core/Maths/math.viewport";
export { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
export { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
export { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
export { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
export { Mesh } from "@babylonjs/core/Meshes/mesh";
export { TransformNode } from "@babylonjs/core/Meshes/transformNode";
export { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
export { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
export { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
export { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
export { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
export { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
export { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
export { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
export { FresnelParameters } from "@babylonjs/core/Materials/fresnelParameters";
export { Texture } from "@babylonjs/core/Materials/Textures/texture";
export { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
export { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
export { ActionManager } from "@babylonjs/core/Actions/actionManager";
export { ExecuteCodeAction } from "@babylonjs/core/Actions/directActions";
export { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";
// Features that switch themselves on when loaded.
import "@babylonjs/core/Meshes/instancedMesh"; // copies of a mesh, for hands
export { Ray } from "@babylonjs/core/Culling/ray"; // and clicking things, which it switches on
import "@babylonjs/core/Animations/animatable";
import "@babylonjs/core/Materials/Textures/Loaders/envTextureLoader";
import "@babylonjs/loaders/glTF/2.0/glTFLoader";
import "@babylonjs/loaders/glTF/glTFFileLoader";
