import React, { useRef, useState } from "react";
import "./VrHud.css";

const REACH = 48; // how far the knob goes, in pixels

// Web page elements on top of the canvas: they take their own finger, so one can walk with one thumb and look with the other.
function Joystick({ onStick }) {
    const [knob, setKnob] = useState(null);
    const centre = useRef(null);
    const finger = useRef(null); // the one that took the stick; others are ignored
    const move = (e) => {
        if (e.pointerId !== finger.current) return;
        let [x, y] = [e.clientX - centre.current.x, e.clientY - centre.current.y];
        const d = Math.hypot(x, y);
        if (d > REACH) { x *= REACH / d; y *= REACH / d; }
        setKnob({ x, y });
        onStick(x / REACH, -y / REACH);
    };
    const down = (e) => {
        if (finger.current !== null) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.getBoundingClientRect();
        centre.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        move(e);
    };
    const up = (e) => {
        if (e.pointerId !== finger.current) return;
        finger.current = null;
        setKnob(null);
        onStick(0, 0);
    };
    return (
        <div className='vr_stick' role='presentation' onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
            <div className='vr_knob' style={knob ? { transform: `translate(${knob.x}px, ${knob.y}px)` } : { transition: 'transform 0.15s' }} />
        </div>
    );
}

function VrHud({ near, rooms, touch, onOpen, onVisit, onStick, onJump, onHeadset }) {
    const [menu, setMenu] = useState(false);
    return (
        <>
            <div className='vr_bar'>
                <a className='vr_button' href='/'>← Portfolio</a>
                <div className='vr_rooms'>
                    <button type='button' className='vr_button' aria-expanded={menu} onClick={() => setMenu(!menu)}>Rooms</button>
                    {menu && (
                        <div className='vr_menu'>
                            {rooms.map((r) => <button type='button' key={r.key} onClick={() => { setMenu(false); onVisit(r.key); }}>{r.name}</button>)}
                        </div>
                    )}
                </div>
                {onHeadset && <button type='button' className='vr_button' onClick={onHeadset}>Enter VR</button>}
            </div>
            <div aria-live='polite' className='vr_near'>
                {near && <button type='button' className='vr_button vr_open' onClick={() => onOpen(near)}>{!touch && <kbd>E</kbd>}{near.title}</button>}
            </div>
            {touch && (
                <>
                    <Joystick onStick={onStick} />
                    <button type='button' className='vr_jump' aria-label='Jump' onPointerDown={(e) => { e.preventDefault(); onJump(); }}>
                        <svg viewBox='0 0 24 24' width='26' height='26' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'><path d='M12 19V6M6 12l6-6 6 6' /></svg>
                    </button>
                </>
            )}
        </>
    );
}

export default VrHud;
