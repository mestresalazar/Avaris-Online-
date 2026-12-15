import mapData from '../../data/maps/map.json';

interface VillagePreview {
    width: number;
    height: number;
    tileSize: number;
    originX: number;
    originY: number;
    data: number[];
    entities: Array<{ x: number; y: number; name: string }>;
}

interface TrailerTileset {
    firstGid: number;
    lastGid: number;
    image: HTMLImageElement;
}

export default class LoginTrailer {
    private canvas = document.querySelector<HTMLCanvasElement>('#login-trailer')!;
    private context = this.canvas.getContext('2d')!;
    private frame = 0;
    private running = false;
    private loaded = false;
    private lastDrawTime = 0;
    private preview?: VillagePreview;
    private tilesets: TrailerTileset[] = [];
    private sprites = new Map<string, HTMLImageElement>();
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
            const response = await fetch('/data/login-village.json', { cache: 'force-cache' });
            if (!response.ok) throw new Error('Village preview unavailable');

            this.preview = (await response.json()) as VillagePreview;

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
        } catch {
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

        const knownNpcNames = new Set([
            'king',
            'royalguard2',
            'royalguard3',
            'redstoremannpc',
            'coder',
            'vendingmachine',
            'guildnpc',
            'guard2',
            'picklenpc'
        ]);
        const names = new Set(
            this.preview.entities
                .map((entity) => entity.name)
                .filter((name) => knownNpcNames.has(name))
        );
        await Promise.all(
            [...names].map(async (name) => {
                try {
                    this.sprites.set(name, await this.loadImage(`/img/sprites/npcs/${name}.png`));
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
        if (!this.preview || !this.loaded) return;

        const width = this.canvas.clientWidth;
        const height = this.canvas.clientHeight;
        if (!width || !height) return;

        this.context.clearRect(0, 0, width, height);

        const tileSize = this.preview.tileSize;
        const scale = Math.max(width / (46 * tileSize), height / (24 * tileSize));
        const sceneWidth = this.preview.width * tileSize * scale;
        const sceneHeight = this.preview.height * tileSize * scale;
        const panX = (Math.sin(time * 0.000045) + 1) * 0.5;
        const panY = (Math.cos(time * 0.000032) + 1) * 0.5;
        const cameraX = Math.max(0, Math.min(sceneWidth - width, sceneWidth * 0.42 - panX * 220));
        const cameraY = Math.max(0, Math.min(sceneHeight - height, sceneHeight * 0.48 - panY * 140));

        this.context.save();
        this.context.scale(scale, scale);
        this.context.translate(-cameraX / scale, -cameraY / scale);

        for (let y = 0; y < this.preview.height; y++) {
            for (let x = 0; x < this.preview.width; x++) {
                let tileId = this.preview.data[x + y * this.preview.width];
                if (!tileId) continue;

                const animation = mapData.animations[tileId as keyof typeof mapData.animations];
                if (animation?.length) {
                    const frameIndex = Math.floor(time / 300) % animation.length;
                    tileId = animation[frameIndex].tileId;
                }

                this.drawTile(tileId, x * tileSize, y * tileSize, tileSize);
            }
        }

        for (const entity of this.preview.entities) {
            const sprite = this.sprites.get(entity.name);
            if (!sprite) continue;

            const frameIndex = Math.floor(time / 480 + entity.x) % Math.max(1, Math.floor(sprite.width / 32));
            const sourceWidth = Math.min(32, sprite.width);
            const sourceHeight = Math.min(32, sprite.height);
            const offsetX = Math.sin(time * 0.0004 + entity.x) * 2;
            const offsetY = Math.sin(time * 0.00025 + entity.y) * 1;

            this.context.drawImage(
                sprite,
                frameIndex * sourceWidth,
                0,
                sourceWidth,
                sourceHeight,
                entity.x * tileSize - 8 + offsetX,
                entity.y * tileSize - 16 + offsetY,
                sourceWidth,
                sourceHeight
            );
        }

        this.context.restore();

        const glow = this.context.createLinearGradient(0, 0, width, height);
        glow.addColorStop(0, 'rgb(255 180 70 / 0)');
        glow.addColorStop(0.5, 'rgb(255 180 70 / 4%)');
        glow.addColorStop(1, 'rgb(255 180 70 / 0)');
        this.context.fillStyle = glow;
        this.context.fillRect(0, 0, width, height);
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
