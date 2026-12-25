import React, { useEffect, useRef, useState } from 'react';
import { Lens_CameraFacing, Transform2D, bootstrapCameraKit, createMediaStreamSource } from '@snap/camera-kit';
import { useParams } from 'react-router-dom';
import './SnapAR.css';

const [WIDTH, HEIGHT] = [320, 570];

// One Camera Kit for the whole visit; a failed start is not kept, so the next try begins again.
let cameraKit = null;
const getCameraKit = () => {
    if (!cameraKit) {
        cameraKit = bootstrapCameraKit({ apiToken: process.env.REACT_APP_SNAP_TOKEN });
        cameraKit.catch(() => { cameraKit = null; });
    }
    return cameraKit;
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Snap sometimes says a lens does not exist and finds it a moment later.
async function loadLens(kit, lensID) {
    const load = () => kit.lensRepository.loadLens(lensID, process.env.REACT_APP_LENS_GROUP_ID);
    try {
        return await load();
    } catch {
        await wait(1200);
        return load();
    }
}

const stop = (stream) => stream?.getTracks().forEach((track) => track.stop());

async function openCamera(video) {
    if (!navigator.mediaDevices) throw Object.assign(new Error('No camera access on this page'), { name: 'NotFoundError' });
    return navigator.mediaDevices.getUserMedia({ video });
}

// Some browsers leave out which way a camera points; its name often tells.
const facesUser = (track) => {
    const { facingMode } = track.getSettings();
    return facingMode ? facingMode === 'user' : /front|user/i.test(track.label);
};

const MESSAGES = {
    LegalError: "Lenses need your OK to Snap's terms before they can start.",
    NotAllowedError: 'The camera is blocked. Allow it for this site in your browser, then try again.',
    NotFoundError: 'No camera was found on this device.',
    OverconstrainedError: 'No camera was found on this device.',
    NotReadableError: 'The camera is busy. Close other apps that use it, then try again.',
    PlatformNotSupportedError: 'This browser cannot run lenses.',
    WebGLError: 'This browser cannot run lenses.',
};
const messageFor = (error) => MESSAGES[error?.name] || 'This lens could not be started right now.';

// Runs one lens on the visitor's camera. In the entry window it takes the place of the picture; /snapar/:lensID shows it on its own page.
function SnapAR({ lensID: given, snapLink }) {
    const params = useParams();
    const lensID = given || params.lensID;
    const box = useRef(null);
    const switchTo = useRef(null);
    const [attempt, setAttempt] = useState(0);
    const [title, setTitle] = useState('');
    const [cameras, setCameras] = useState([]);
    const [camera, setCamera] = useState('');
    const [running, setRunning] = useState(false);
    const [failed, setFailed] = useState(null);

    useEffect(() => {
        let gone = false;
        let session = null;
        let stream = null;
        let canvas = null;
        let latest = 0;
        let busy = Promise.resolve();

        const close = () => {
            switchTo.current = null;
            stop(stream);
            stream = null;
            canvas?.remove();
            // A session that broke may refuse to be closed
            session?.destroy().catch(() => { });
            session = null;
        };
        const fail = (error) => {
            if (gone) return;
            console.error(error);
            close();
            setRunning(false);
            setFailed(messageFor(error));
        };

        const swap = async (video) => {
            stop(stream); // phones open one camera at a time
            const opened = await openCamera(video);
            if (gone || !session) return stop(opened);
            stream = opened;
            const [track] = stream.getVideoTracks();
            const front = facesUser(track);
            const source = createMediaStreamSource(stream, { cameraType: front ? 'front' : 'back' });
            await session.setSource(source);
            if (gone || !session) return undefined;
            await source.setRenderSize(WIDTH, HEIGHT);
            if (gone || !session) return undefined;
            if (front) source.setTransform(Transform2D.MirrorX);
            setCamera(track.getSettings().deviceId || '');
            return session.play();
        };
        // One camera after the other; of several quick choices only the last one counts.
        const show = (video) => {
            const mine = ++latest;
            const job = busy.then(() => (mine === latest && !gone && session ? swap(video) : undefined));
            busy = job.catch(() => { });
            return job;
        };

        const start = async () => {
            const kit = await getCameraKit();
            if (gone) return;
            const lens = await loadLens(kit, lensID);
            if (gone) return;
            const opened = await kit.createSession();
            if (gone) { opened.destroy().catch(() => { }); return; }
            session = opened;
            session.events.addEventListener('error', ({ detail }) => {
                // Others, like a picture that could not be read, do not stop the lens
                if (['LensExecutionError', 'LensAbortError'].includes(detail.error?.name)) fail(detail.error);
            });
            setTitle(lens.name);
            await session.applyLens(lens); // asks for Snap's terms the first time
            if (gone || !session) return;
            const back = lens.cameraFacingPreference === Lens_CameraFacing.CAMERA_FACING_BACK;
            await show({ facingMode: back ? 'environment' : 'user' });
            if (gone || !session) return;
            canvas = session.output.live;
            box.current.prepend(canvas);
            setRunning(true);
            // Names of cameras are only given once one is allowed
            const devices = await navigator.mediaDevices.enumerateDevices();
            if (gone) return;
            setCameras(devices.filter(({ kind }) => kind === 'videoinput'));
            switchTo.current = (deviceId) => show({ deviceId: { exact: deviceId } }).catch(fail);
        };

        setFailed(null);
        setRunning(false);
        // The pressed button is gone; without this Escape would not close the entry window.
        box.current.focus({ preventScroll: true });
        start().catch(fail).finally(() => {
            // Snap's own window takes the focus away
            if (!gone && document.activeElement === document.body) box.current?.focus({ preventScroll: true });
        });
        return () => { gone = true; close(); };
    }, [lensID, attempt]);

    const player = (
        <div className='lens_box' ref={box} tabIndex={-1} aria-busy={!running && !failed}>
            {!running && !failed && <p className='lens_note' role='status'><span className='lens_spinner' />Starting the lens…</p>}
            {failed && (
                <div className='lens_note' role='alert'>
                    <p>{failed}</p>
                    <button type='button' onClick={() => setAttempt(attempt + 1)}>Try again</button>
                    {snapLink && <a href={snapLink} target='_blank' rel='noreferrer'>Try on Snapchat</a>}
                </div>
            )}
            {running && cameras.length > 1 && (
                <select className='lens_camera' aria-label='Camera' value={camera} onChange={(e) => switchTo.current?.(e.target.value)}>
                    {cameras.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
                </select>
            )}
        </div>
    );
    if (given) return player;
    return <div className='lens_page'><h1>{title}</h1>{player}</div>;
}

export default SnapAR;
