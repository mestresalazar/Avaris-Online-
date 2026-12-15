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

interface TrailerAnimatedTile {
    tileId: number;
    x: number;
    y: number;
    high: boolean;
    horizontal: boolean;
    vertical: boolean;
    diagonal: boolean;
}

interface TrailerSceneCache {
    low: HTMLCanvasElement;
    high: HTMLCanvasElement;
    animated: TrailerAnimatedTile[];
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
    private sceneCaches = new Map<string, TrailerSceneCache>();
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
            const preview = JSON.parse(previewText) as TrailerPreview;
            this.preview = {
                scenes: preview.scenes.filter(
                    (scene) => scene.name === 'Patsow' || scene.name === 'Aynor'
                )
            };

            await Promise.all(
                mapData.tilesets.map(async (tileset) => {
                    const image = await this.loadImage(`/img/${tileset.path}`);
                    this.tilesets.push({
                        firstGid: tileset.firstGid,
                        lastGid: tileset.lastGid,
                        image
                    });
                })
            );
            this.tilesets.sort((a, b) => a.firstGid - b.firstGid);

            await this.loadEntities();
            this.buildSceneCaches();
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

    private buildSceneCaches(): void {
        if (!this.preview) return;

        for (const scene of this.preview.scenes) {
            const low = document.createElement('canvas');
            const high = document.createElement('canvas');
            const pixelWidth = scene.width * scene.tileSize;
            const pixelHeight = scene.height * scene.tileSize;
            low.width = pixelWidth;
            low.height = pixelHeight;
            high.width = pixelWidth;
            high.height = pixelHeight;

            const lowContext = low.getContext('2d')!;
            const highContext = high.getContext('2d')!;
            const cache: TrailerSceneCache = { low, high, animated: [] };

            lowContext.imageSmoothingEnabled = false;
            highContext.imageSmoothingEnabled = false;

            for (let y = 0; y < scene.height; y++) {
                for (let x = 0; x < scene.width; x++) {
                    const rawTile = scene.data[x + y * scene.width];
                    const entries = Array.isArray(rawTile) ? rawTile : [rawTile];

                    for (const entry of entries) {
                        if (!entry) continue;

                        const horizontal = !!(entry & 0x80_00_00_00);
                        const vertical = !!(entry & 0x40_00_00_00);
                        const diagonal = !!(entry & 0x20_00_00_00);
                        const tileId =
                            entry & ~(0x80_00_00_00 | 0x40_00_00_00 | 0x20_00_00_00);
                        if (
                            !this.tilesets.some(
                                (tileset) =>
                                    tileId >= tileset.firstGid && tileId <= tileset.lastGid
                            )
                        )
                            continue;
                        const highTile = mapData.high.includes(tileId);
                        const context = highTile ? highContext : lowContext;

                        if (mapData.animations[tileId as keyof typeof mapData.animations]?.length) {
                            cache.animated.push({
                                tileId,
                                x,
                                y,
                                high: highTile,
                                horizontal,
                                vertical,
                                diagonal
                            });
                            continue;
                        }

                        this.drawCachedTile(
                            context,
                            tileId,
                            x,
                            y,
                            scene.tileSize,
                            horizontal,
                            vertical,
                            diagonal
                        );
                    }
                }
            }

            this.sceneCaches.set(scene.name, cache);
        }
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
            this.context.clearRect(
                0,
                0,
                this.canvas.width,
                this.canvas.height
            );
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
        const selectedScene = new URLSearchParams(window.location.search).get('scene')?.toLowerCase();
        const selectedIndex = selectedScene
            ? this.preview.scenes.findIndex((scene) =>
                  scene.name.toLowerCase() === selectedScene
              )
            : -1;
        const sceneIndex =
            selectedIndex >= 0
                ? selectedIndex
                : Math.floor(time / cycleDuration) % this.preview.scenes.length;
        const nextSceneIndex = (sceneIndex + 1) % this.preview.scenes.length;
        const transitionProgress =
            selectedIndex >= 0
                ? 0
                : cyclePosition < 0.82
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
        this.context.beginPath();
        this.context.rect(0, 0, scene.width * tileSize, scene.height * tileSize);
        this.context.clip();

        const cache = this.sceneCaches.get(scene.name);
        if (cache) {
            this.context.drawImage(cache.low, 0, 0);
            this.drawAnimatedCache(cache.animated, time, tileSize, false);
        }
        this.drawEntities(scene, time, tileSize);
        if (cache) {
            this.context.drawImage(cache.high, 0, 0);
            this.drawAnimatedCache(cache.animated, time, tileSize, true);
        }

        this.context.restore();
    }

    private drawCachedTile(
        context: CanvasRenderingContext2D,
        tileId: number,
        x: number,
        y: number,
        tileSize: number,
        horizontal: boolean,
        vertical: boolean,
        diagonal: boolean
    ): void {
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
            context.drawImage(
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

        context.save();
        context.translate(destinationX + tileSize / 2, destinationY + tileSize / 2);
        if (diagonal) context.rotate(Math.PI / 2);
        if (horizontal) context.scale(-1, 1);
        if (vertical) context.scale(1, -1);
        context.drawImage(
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
        context.restore();
    }

    private drawAnimatedCache(
        animated: TrailerAnimatedTile[],
        time: number,
        tileSize: number,
        highLayer: boolean
    ): void {
        for (const tile of animated) {
            if (tile.high !== highLayer) continue;

            const animation =
                mapData.animations[tile.tileId as keyof typeof mapData.animations];
            if (!animation?.length) continue;

            const totalDuration = animation.reduce(
                (total, frame) => total + frame.duration,
                0
            );
            let elapsed = totalDuration ? time % totalDuration : 0;
            let frameIndex = 0;
            for (let index = 0; index < animation.length; index++) {
                elapsed -= animation[index].duration;
                if (elapsed < 0) {
                    frameIndex = index;
                    break;
                }
            }
            const frameTileId = animation[frameIndex].tileId;
            this.drawCachedTile(
                this.context,
                frameTileId,
                tile.x,
                tile.y,
                tileSize,
                tile.horizontal,
                tile.vertical,
                tile.diagonal
            );
        }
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
