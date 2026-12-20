// 입력
// 키보드: W/S(↑/↓) 앞뒤 · A/D(←/→) 돌기 · Space/Enter 하기 · E 둘째 할 일 · Q 꾸미기 · 1~9 소품 · Z 되돌리기 · P 사진
// 마우스: 끌면 둘러보기(꾸밀 땐 눈사람 돌려 보기) · 짧게 누르면 톡 · 휠은 가까이/멀리
// 터치: 왼쪽 아래 스틱(위아래 걷기, 좌우 돌기) · 끌어서 둘러보기 · 톡
export class Input {
  constructor(canvas, { isTouch, joystick, onAction, onAlt, onPhoto, onDecor, onPick, onUndo, onTap, onHover }) {
    this.canvas = canvas; this.isTouch = isTouch; this.joystick = joystick;
    this.cb = { onAction, onAlt, onPhoto, onDecor, onPick, onUndo, onTap, onHover };
    this.keys = new Set(); this.move = { x: 0, y: 0 };
    this.look = { dx: 0, dy: 0 }; this.zoom = 0;
    this.lastLook = -1e9;        // 마지막으로 직접 둘러본 때 (자동 시선과 다투지 않게)
    this.enabled = false; this.stickEnabled = true;
    this.looks = new Map(); this.joyId = null; this.joyCenter = null;

    addEventListener('keydown', e => {
      if (!this.enabled) return;
      this.keys.add(e.code);
      if (e.repeat) return;
      const c = this.cb;
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); c.onAction(); }
      else if (e.code === 'KeyE' || e.code === 'KeyF') c.onAlt();
      else if (e.code === 'KeyP') c.onPhoto();
      else if (e.code === 'KeyQ' || e.code === 'Tab') { e.preventDefault(); c.onDecor(); }
      else if (e.code === 'KeyZ' || e.code === 'Backspace') c.onUndo();
      else { const n = /^Digit([1-9])$/.exec(e.code); if (n) c.onPick(+n[1] - 1); }
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      if (isTouch && this.stickEnabled && e.clientX < innerWidth * 0.45 && e.clientY > innerHeight * 0.45 && this.joyId === null) {
        const r = joystick.getBoundingClientRect();
        this.joyId = e.pointerId; this.joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        this.updateJoystick(e);
      } else this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!this.enabled) return;
      if (e.pointerId === this.joyId) { this.updateJoystick(e); return; }
      const l = this.looks.get(e.pointerId);
      if (!l) { if (e.pointerType === 'mouse') this.cb.onHover(e.clientX, e.clientY); return; }
      const dx = e.clientX - l.x, dy = e.clientY - l.y;
      // 두 손가락: 벌리고 오므려 가까이/멀리 (둘러보기는 안 함)
      if (this.looks.size === 2) {
        const o = [...this.looks.values()].find(q => q !== l);
        const before = Math.hypot(l.x - o.x, l.y - o.y), after = Math.hypot(e.clientX - o.x, e.clientY - o.y);
        this.zoom -= (after - before) * 4;
        l.x = e.clientX; l.y = e.clientY; l.moved += 99;
        return;
      }
      l.x = e.clientX; l.y = e.clientY; l.moved += Math.abs(dx) + Math.abs(dy);
      if (l.moved > 8) {
        const k = isTouch ? 0.005 : 0.004;
        this.look.dx += dx * k; this.look.dy += dy * k;
        this.lastLook = performance.now();
        this.canvas.classList.add('dragging');
      }
    });
    const end = e => {
      if (e.pointerId === this.joyId) { this.joyId = null; this.move.x = this.move.y = 0; joystick.firstElementChild.style.transform = ''; return; }
      const l = this.looks.get(e.pointerId);
      if (l && l.moved <= 8 && performance.now() - l.t < 400 && e.type === 'pointerup') this.cb.onTap(e.clientX, e.clientY, e.button);
      this.looks.delete(e.pointerId);
      if (!this.looks.size) this.canvas.classList.remove('dragging');
    };
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this.cb.onHover(null, null); });
    canvas.addEventListener('wheel', e => { if (!this.enabled) return; e.preventDefault(); this.zoom += e.deltaY; }, { passive: false });
  }

  updateJoystick(e) {
    const dx = e.clientX - this.joyCenter.x, dy = e.clientY - this.joyCenter.y, max = 46;
    const d = Math.min(max, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
    this.joystick.firstElementChild.style.transform = `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px)`;
    this.move.x = Math.cos(a) * d / max; this.move.y = -Math.sin(a) * d / max;
  }
  releaseStick() { this.joyId = null; this.move.x = this.move.y = 0; this.joystick.firstElementChild.style.transform = ''; }

  // 이번 프레임 입력: y 앞뒤(-1~1) · turn 돌기(-1~1, 오른쪽 +)
  axes() {
    let y = this.move.y, turn = this.move.x;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) turn -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) turn += 1;
    return { y: Math.max(-1, Math.min(1, y)), turn: Math.max(-1, Math.min(1, turn)), run: k.has('ShiftLeft') || k.has('ShiftRight') };
  }
  takeLook() { const l = { ...this.look }; this.look.dx = this.look.dy = 0; return l; }
  takeZoom() { const z = this.zoom; this.zoom = 0; return z; }
}
