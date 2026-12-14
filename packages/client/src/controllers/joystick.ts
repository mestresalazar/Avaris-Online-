import type Game from '../game';

/**
 * Joystick controller for mobile devices.
 */
export default class JoystickController {
    private container: HTMLDivElement = document.querySelector('#joystick')!;
    private handle: HTMLDivElement = document.querySelector('#joystick-handle')!;

    private position!: Position;
    private direction!: Position;
    private lastDestination = '';
    private lastMoveTime = 0;
    private frame = 0;
    /** Whether or not the joystick is being moving. */
    private moving = false;

    public constructor(public game: Game) {
        this.container.addEventListener('touchstart', (event) => {
            this.handle.classList.add('active');
            this.onTouch(event);
        });
        this.container.addEventListener('touchmove', this.onTouch.bind(this));
        this.container.addEventListener('touchend', this.onTouchEnd.bind(this));
        this.container.addEventListener('touchcancel', this.onTouchEnd.bind(this));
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
        let [{ clientX, clientY }] = event.touches,
            { left, top, width, height } = this.container.getBoundingClientRect(),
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
            // Project a short continuous path ahead instead of repeatedly issuing
            // the same adjacent tile while the stick remains in one direction. Stop
            // the projection on the first active door so the server sees its exact tile.
            let lookAhead = 3,
                gridX: number,
                gridY: number;

            for (let step = 1; step <= lookAhead; step++) {
                let doorX = player.gridX + this.position.x * step,
                    doorY = player.gridY + this.position.y * step;

                if (map.isDoor(doorX, doorY)) {
                    lookAhead = step;
                    break;
                }
            }

            gridX = player.gridX + this.position.x * lookAhead;
            gridY = player.gridY + this.position.y * lookAhead;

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
