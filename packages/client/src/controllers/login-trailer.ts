import mapData from '../../data/maps/map.json';
import spriteData from '../../data/sprites.json';

interface TrailerScene {
    name: string;
    width: number;
    height: number;
    tileSize: number;
    originX: number;
    originY: number;
    data: Array<number | number[]>;
    entities: Array<{ x: number; y: number; name: string }>;
}

interface TrailerPreview {
    scenes: TrailerScene[];
}

interface TrailerTileset {
    firstGid: number;
    lastGid: number;
    image: HTMLImageElement;
}

interface TrailerSpriteData {
    id: string;
    width?: number;
    height?: number;
    offsetX?: number;
    offsetY?: number;
    animations?: {
        [name: string]: {
            length: number;
            row: number;
        };
    };
}

interface TrailerSprite {
    image: HTMLImageElement;
    data: TrailerSpriteData;
}

export default class LoginTrailer {
    private canvas = document.querySelector<HTMLCanvasElement>('#login-trailer')!;
    private context = this.canvas.getContext('2d')!;
    private frame = 0;
    private running = false;
    private loaded = false;
    private lastDrawTime = 0;
    private preview?: TrailerPreview;
    private tilesets: TrailerTileset[] = [];
    private sprites = new Map<string, TrailerSprite>();
    private shadow?: HTMLImageElement;
    private observer: MutationObserver;

    public constructor() {
        this.observer = new MutationObserver(() => this.syncVisibility());
        this.observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        window.addEventListener('resize', () => this.resize());
        document.addEventListener('visibilitychange', () => this.syncVisibility());

        this.resize();
        this.syncVisibility();
        this.load();
    }

    private async load(): Promise<void> {
        try {
            const response = await fetch('/data/login-village.json', { cache: 'no-store' });
            if (!response.ok) throw new Error('Village preview unavailable');

            const previewText = await response.text();
            this.preview = JSON.parse(previewText) as TrailerPreview;

            const tilesetPaths = [
                '/img/tilesets/tilesheet-1.png',
                '/img/tilesets/tilesheet-2.png',
                '/img/tilesets/tilesheet-3.png',
                '/img/tilesets/tilesheet-4.png'
            ];
            const ranges = [
                [0, 4095],
                [4096, 10239],
                [10240, 14335],
                [14992, 19087]
            ] as const;

            await Promise.all(
                tilesetPaths.map(async (path, index) => {
                    const image = await this.loadImage(path);
                    this.tilesets.push({
                        firstGid: ranges[index][0],
                        lastGid: ranges[index][1],
                        image
                    });
                })
            );

            await this.loadEntities();
            this.loaded = true;
            this.draw(performance.now());
        } catch (error) {
            console.error('Login trailer unavailable:', error);
            this.canvas.classList.add('fallback');
        }
    }

    private loadImage(path: string): Promise<HTMLImageElement> {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = path;
        });
    }

    private async loadEntities(): Promise<void> {
        if (!this.preview) return;

        try {
            this.shadow = await this.loadImage('/img/sprites/shadow.png');
        } catch {}

        const names = new Set(
            this.preview.scenes.flatMap((scene) => scene.entities.map((entity) => entity.name))
        );
        await Promise.all(
            [...names].map(async (name) => {
                const data = (spriteData as TrailerSpriteData[]).find(
                    (candidate) => candidate.id.endsWith(`/${name}`)
                );
                if (!data) return;

                try {
                    const image = await this.loadImage(`/img/sprites/${data.id}.png`);
                    this.sprites.set(name, { image, data });
                } catch {}
            })
        );
    }

    private syncVisibility(): void {
        const shouldRun = document.body.classList.contains('intro') && !document.hidden;
        if (shouldRun && !this.running) {
            this.running = true;
            this.resize();
            this.frame = requestAnimationFrame((time) => this.animate(time));
        } else if (!shouldRun && this.running) {
            this.running = false;
            cancelAnimationFrame(this.frame);
        }
    }

    private animate(time: number): void {
        if (!this.running) return;

        if (time - this.lastDrawTime >= 33) {
            this.lastDrawTime = time;
            this.draw(time);
        }
        this.frame = requestAnimationFrame((nextTime) => this.animate(nextTime));
    }

    private resize(): void {
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.round(this.canvas.clientWidth * ratio);
        this.canvas.height = Math.round(this.canvas.clientHeight * ratio);
        this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
        this.context.imageSmoothingEnabled = false;
    }

    private draw(time: number): void {
        if (!this.preview?.scenes.length || !this.loaded) return;

        const width = this.canvas.clientWidth;
        const height = this.canvas.clientHeight;
        if (!width || !height) return;

        this.context.clearRect(0, 0, width, height);

        const cycleDuration = 18_000;
        const cyclePosition = (time % cycleDuration) / cycleDuration;
        const sceneIndex =
            Math.floor(time / cycleDuration) % this.preview.scenes.length;
        const nextSceneIndex = (sceneIndex + 1) % this.preview.scenes.length;
        const transitionProgress =
            cyclePosition < 0.82
                ? 0
                : Math.min(1, (cyclePosition - 0.82) / 0.18);
        const easedTransition =
            transitionProgress * transitionProgress * (3 - 2 * transitionProgress);

        this.drawScene(
            this.preview.scenes[sceneIndex],
            time,
            width,
            height,
            1 - easedTransition
        );
        if (easedTransition > 0) {
            this.drawScene(
                this.preview.scenes[nextSceneIndex],
                time,
                width,
                height,
                easedTransition
            );
        }

        const glow = this.context.createLinearGradient(0, 0, width, height);
        glow.addColorStop(0, 'rgb(255 180 70 / 0)');
        glow.addColorStop(0.5, 'rgb(255 180 70 / 4%)');
        glow.addColorStop(1, 'rgb(255 180 70 / 0)');
        this.context.fillStyle = glow;
        this.context.fillRect(0, 0, width, height);
    }

    private drawScene(
        scene: TrailerScene,
        time: number,
        width: number,
        height: number,
        alpha: number
    ): void {
        const tileSize = scene.tileSize;
        const scale = Math.max(width / (46 * tileSize), height / (24 * tileSize));
        const sceneWidth = scene.width * tileSize * scale;
        const sceneHeight = scene.height * tileSize * scale;
        const panX = (Math.sin(time * 0.000045) + 1) * 0.5;
        const panY = (Math.cos(time * 0.000032) + 1) * 0.5;
        const cameraX = Math.max(0, Math.min(sceneWidth - width, sceneWidth * 0.42 - panX * 220));
        const cameraY = Math.max(0, Math.min(sceneHeight - height, sceneHeight * 0.48 - panY * 140));

        this.context.save();
        this.context.globalAlpha = alpha;
        this.context.scale(scale, scale);
        this.context.translate(-cameraX / scale, -cameraY / scale);

        this.drawMapTiles(scene, time, tileSize, false);
        this.drawEntities(scene, time, tileSize);
        this.drawMapTiles(scene, time, tileSize, true);

        this.context.restore();
    }

    private drawMapTiles(
        scene: TrailerScene,
        time: number,
        tileSize: number,
        highLayer: boolean
    ): void {
        for (let y = 0; y < scene.height; y++) {
            for (let x = 0; x < scene.width; x++) {
                const rawTile = scene.data[x + y * scene.width];
                const entries = Array.isArray(rawTile) ? rawTile : [rawTile];

                for (const entry of entries) {
                    this.drawMapEntry(entry, x, y, time, tileSize, highLayer);
                }
            }
        }
    }

    private drawMapEntry(
        entry: number,
        x: number,
        y: number,
        time: number,
        tileSize: number,
        highLayer: boolean
    ): void {
        if (!entry) return;

        const horizontal = !!(entry & 0x80_00_00_00);
        const vertical = !!(entry & 0x40_00_00_00);
        const diagonal = !!(entry & 0x20_00_00_00);
        let tileId = entry & ~(0x80_00_00_00 | 0x40_00_00_00 | 0x20_00_00_00);

        const isHighTile = mapData.high.includes(tileId);
        if (isHighTile !== highLayer) return;

        const animation = mapData.animations[tileId as keyof typeof mapData.animations];
        if (animation?.length) {
            const frameIndex = Math.floor(time / 300) % animation.length;
            tileId = animation[frameIndex].tileId;
        }

        const tileset = this.tilesets.find(
            (candidate) => tileId >= candidate.firstGid && tileId <= candidate.lastGid
        );
        if (!tileset) return;

        const relative = tileId - tileset.firstGid;
        const columns = tileset.image.width / tileSize;
        const sourceX = (relative % columns) * tileSize;
        const sourceY = Math.floor(relative / columns) * tileSize;
        const destinationX = x * tileSize;
        const destinationY = y * tileSize;
        const transformed = horizontal || vertical || diagonal;

        if (!transformed) {
            this.context.drawImage(
                tileset.image,
                sourceX,
                sourceY,
                tileSize,
                tileSize,
                destinationX,
                destinationY,
                tileSize,
                tileSize
            );
            return;
        }

        this.context.save();
        this.context.translate(destinationX + tileSize / 2, destinationY + tileSize / 2);
        if (diagonal) this.context.rotate(Math.PI / 2);
        if (horizontal) this.context.scale(-1, 1);
        if (vertical) this.context.scale(1, -1);
        this.context.drawImage(
            tileset.image,
            sourceX,
            sourceY,
            tileSize,
            tileSize,
            -tileSize / 2,
            -tileSize / 2,
            tileSize,
            tileSize
        );
        this.context.restore();
    }

    private drawEntities(scene: TrailerScene, time: number, tileSize: number): void {
        const entities = [...scene.entities].sort((a, b) => a.y - b.y);

        for (const entity of entities) {
            const sprite = this.sprites.get(entity.name);
            if (!sprite) continue;

            const data = sprite.data;
            const width = data.width || 32;
            const height = data.height || 32;
            const offsetX = data.offsetX || 0;
            const offsetY = data.offsetY || 0;
            const destinationX = entity.x * tileSize;
            const destinationY = entity.y * tileSize;
            const isTree = data.id.startsWith('trees/');

            if (this.shadow && !isTree) {
                this.context.drawImage(
                    this.shadow,
                    0,
                    0,
                    this.shadow.width,
                    this.shadow.height,
                    destinationX - 8,
                    destinationY - 2,
                    this.shadow.width,
                    this.shadow.height
                );
            }

            let sourceX = 0;
            let sourceY = 0;
            const animation = data.animations?.walk_down || data.animations?.idle_down;
            if (animation?.length) {
                const frameIndex =
                    data.animations?.walk_down
                        ? Math.floor(time / 180 + entity.x) % animation.length
                        : 0;
                sourceX = frameIndex * width;
                sourceY = animation.row * height;
            }

            this.context.drawImage(
                sprite.image,
                sourceX,
                sourceY,
                width,
                height,
                destinationX + offsetX,
                destinationY + offsetY,
                width,
                height
            );
        }
    }

    private drawTile(tileId: number, x: number, y: number, tileSize: number): void {
        const tileset = this.tilesets.find(
            (candidate) => tileId >= candidate.firstGid && tileId <= candidate.lastGid
        );
        if (!tileset) return;

        const relative = tileId - tileset.firstGid;
        const columns = tileset.image.width / tileSize;
        const sourceX = (relative % columns) * tileSize;
        const sourceY = Math.floor(relative / columns) * tileSize;

        this.context.drawImage(
            tileset.image,
            sourceX,
            sourceY,
            tileSize,
            tileSize,
            x,
            y,
            tileSize,
            tileSize
        );
    }
}
