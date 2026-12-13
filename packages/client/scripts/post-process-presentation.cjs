const fs = require('fs');
const path = require('path');

const dist = path.resolve(__dirname, '..', 'dist');
const title = 'Avaris';
const name = 'Avaris Online';
const description =
    'Avaris Online is a browser-based 2D fantasy MMORPG. Explore Avaris, battle monsters, complete quests, join guilds and adventure with players around the world.';

function processHtml(directory) {
    for (const file of fs.readdirSync(directory, { withFileTypes: true })) {
        const filePath = path.join(directory, file.name);
        if (file.isDirectory()) processHtml(filePath);
        if (!file.isFile() || !file.name.endsWith('.html')) continue;

        let html = fs.readFileSync(filePath, 'utf8');
        html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
        html = html.replace(/<meta name="application-name"[^>]*>/, `<meta name="application-name" content="${name}" />`);
        html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${description}" />`);
        fs.writeFileSync(filePath, html);
    }
}

processHtml(dist);

for (const locale of ['', '-de', '-en', '-es', '-fr', '-pt', '-ro', '-ru', '-tl']) {
    const filePath = path.join(dist, `manifest${locale}.webmanifest`);
    if (!fs.existsSync(filePath)) continue;

    const manifest = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    manifest.name = name;
    manifest.short_name = name;
    manifest.description = description;
    fs.writeFileSync(filePath, JSON.stringify(manifest, null, 2));
}
