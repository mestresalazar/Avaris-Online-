import type Game from '../game';

/**
 * Joystick controller for mobile devices.
 */
export default class JoystickController {
    private container: HTMLDivElement = document.querySelector('#joystick')!;
    private handle: HTMLDivElement = document.querySelector('#joystick-handle')!;

    private position!: Position;
    private direction!: Position;
    private dragging = false;
    private lastDestination = '';
    private lastMoveTime = 0;
    private frame = 0;
    private pointerId: number | undefined;
    private pointerDragging = false;
    /** Whether or not the joystick is being moving. */
    private moving = false;

    public constructor(public game: Game) {
        this.container.addEventListener('mousedown', (event) => {
            if (event.button !== 0) return;
            this.dragging = true;
            this.handle.classList.add('active');
            this.onPoint(event.clientX, event.clientY);
        });

        window.addEventListener('mousemove', (event) => {
            if (!this.dragging) return;
            this.onPoint(event.clientX, event.clientY);
        });

        window.addEventListener('mouseup', () => {
            if (!this.dragging) return;
            this.dragging = false;
            this.onTouchEnd();
        });

        this.container.addEventListener('touchstart', (event) => {
            if (this.pointerDragging) return;
            this.handle.classList.add('active');
            this.onTouch(event);
        });
        window.addEventListener('touchmove', (event) => {
            if (!this.pointerDragging) this.onTouch(event);
        });
        window.addEventListener('touchend', () => {
            if (!this.pointerDragging) this.onTouchEnd();
        });
        window.addEventListener('touchcancel', () => {
            if (!this.pointerDragging) this.onTouchEnd();
        });

        this.container.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'mouse') return;

            this.pointerDragging = true;
            this.pointerId = event.pointerId;
            try {
                this.container.setPointerCapture?.(event.pointerId);
            } catch {}
            this.handle.classList.add('active');
            this.onPointer(event);
        });

        window.addEventListener('pointermove', (event) => {
            if (!this.pointerDragging || event.pointerId !== this.pointerId) return;
            if (event.pointerType === 'mouse') return;
            this.onPointer(event);
        });

        window.addEventListener('pointerup', (event) => {
            if (!this.pointerDragging || event.pointerId !== this.pointerId) return;
            this.pointerDragging = false;
            this.pointerId = undefined;
            this.onTouchEnd();
        });

        window.addEventListener('pointercancel', (event) => {
            if (!this.pointerDragging || event.pointerId !== this.pointerId) return;
            this.pointerDragging = false;
            this.pointerId = undefined;
            this.onTouchEnd();
        });
    }

    /**
     * Show the joystick.
     */

    public show() {
        this.container.hidden = false;
    }

    /**
     * Hide the joystick.
     */

    public hide() {
        this.container.hidden = true;
    }

    /**
     * Handles the touch event for the joystick.
     * @param event The touch event.
     */

    private onTouch(event: TouchEvent) {
        let [{ clientX, clientY }] = event.touches;
        this.onPoint(clientX, clientY);
    }

    private onPointer(event: PointerEvent) {
        this.onPoint(event.clientX, event.clientY);
    }

    private onPoint(clientX: number, clientY: number) {
        let { left, top, width, height } = this.container.getBoundingClientRect(),
            // Calculate the distance from the center of the joystick (both from 0 to 1).
            dx = Math.max(0, Math.min(1, (clientX - left) / width)),
            dy = Math.max(0, Math.min(1, (clientY - top) / height)),
            // Calculate and restrict the distance from the center of the joystick (from 0 to 0.75).
            distance = Math.min(0.75, Math.hypot(dx - 0.5, dy - 0.5) * 2),
            // Using the distance, calculate the angle of the joystick (from -PI to PI).
            angle = Math.atan2(dy - 0.5, dx - 0.5),
            // Unit vector of the angle (from -1 to 1).
            ux = Math.cos(angle),
            uy = Math.sin(angle);

        // Translate the handle to the calculated position.
        this.handle.style.transform = `translate(${ux * distance * 100}%, ${uy * distance * 100}%)`;

        // If the distance is less than 0.25, we don't want to move.
        if (distance < 0.25) {
            this.moving = false;
            this.game.player.joystickMovement = false;
            this.direction = undefined!;
            this.lastDestination = '';
            this.lastMoveTime = 0;
            if (this.frame) cancelAnimationFrame(this.frame);
            this.frame = 0;

            return;
        }

        let wasMoving = this.moving,
            { direction } = this,
            angularDifference = direction
                ? Math.atan2(
                      Math.sin(angle - Math.atan2(direction.y, direction.x)),
                      Math.cos(angle - Math.atan2(direction.y, direction.x))
                  )
                : Infinity;

        // Keep the current 8-way direction through small touch variations near a sector edge.
        if (!direction || Math.abs(angularDifference) > Math.PI / 8 + Math.PI / 32) {
            let sector = Math.round(angle / (Math.PI / 4));
            direction = {
                x: Math.round(Math.cos(sector * (Math.PI / 4))),
                y: Math.round(Math.sin(sector * (Math.PI / 4)))
            };
        }

        let {
                direction: currentDirection,
                game: { player }
            } = this,
            { x: directionX, y: directionY } = direction,
            { x: currentX = 0, y: currentY = 0 } = currentDirection || {},
            directionChanged =
                !currentDirection || currentX !== directionX || currentY !== directionY;

        // Set the position and start moving.
        this.position = { x: directionX, y: directionY };
        this.direction = { x: directionX, y: directionY };
        if (directionChanged) this.lastDestination = '';
        this.moving = true;
        player.joystickMovement = true;

        // Only call `move` if we weren't already moving.
        if (!wasMoving) this.move();
    }

    /**
     * Handles the movement of the player using the joystick's position.
     */

    private move() {
        let { player, map, input } = this.game,
            now = performance.now();

        if (this.moving && now - this.lastMoveTime >= 160) {
            let gridX = player.gridX + this.position.x,
                gridY = player.gridY + this.position.y;

            let destination = `${gridX}:${gridY}`,
                x = gridX * map.tileSize,
                y = gridY * map.tileSize;

            if (this.lastDestination !== destination) {
                input.player.disableAction = false;
                input.move({ x, y, gridX, gridY }, false, true);
                this.lastDestination = destination;
                this.lastMoveTime = now;
            }
        }

        if (this.moving) this.frame = requestAnimationFrame(this.move.bind(this));
    }

    /**
     * Handles the touch end event for the joystick.
     */

    private onTouchEnd() {
        this.moving = false;
        this.game.player.joystickMovement = false;
        this.direction = undefined!;
        this.lastDestination = '';
        this.lastMoveTime = 0;
        if (this.frame) cancelAnimationFrame(this.frame);
        this.frame = 0;

        this.handle.classList.remove('active');
        this.handle.style.transform = '';
    }
}
