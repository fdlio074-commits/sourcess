function searchResults(html) {
    const results = [];
    const baseUrl = "https://sololatino.net";

    // Patrón del HTML: [TITULO](https://sololatino.net/serie/slug) o /pelicula/slug
    const itemRegex = /\[([^\]]+)\]\((https:\/\/sololatino\.net\/(?:serie|pelicula)\/[^\/\)]+)\)/g;
    let match;
    const seen = new Set();

    while ((match = itemRegex.exec(html)) !== null) {
        const title = match[1].trim();
        const href = match[2].trim();

        // Excluir duplicados, links de navegación y episodios
        if (seen.has(href)) continue;
        if (title.startsWith('Ver ') || title.length < 2) continue;
        seen.add(href);

        // Buscar imagen TMDB asociada
        const imgRegex = new RegExp(
            '\\(https://image\\.tmdb\\.org/t/p/w500/[^)]+\\)(?=[\\s\\S]{0,300}' +
            href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')'
        );
        const imgMatch = html.match(imgRegex);
        const image = imgMatch ? imgMatch[0].slice(1, -1) : '';

        results.push({ title, image, href });
    }

    return results;
}

function extractDetails(html) {
    const details = [];

    // Descripción: párrafo principal de sinopsis
    const descMatch = html.match(/Narra|Una|Un|En |El |La |Los |Las [\s\S]{20,500}?\n/);
    // Mejor: buscar el meta description
    const metaDesc = html.match(/meta-description:\s*([^\n]+)/);
    let description = metaDesc ? metaDesc[1].replace(/\.\.\.$/, '').trim() : '';

    // Año
    const yearMatch = html.match(/(\d{4})\s+\d+\s*temp\.|(\d{4})\s+[A-Z]{2}/);
    let airdate = yearMatch ? (yearMatch[1] || yearMatch[2]) : '';

    // Tipo (Serie, Anime, Película)
    const typeMatch = html.match(/Anime|Serie|Película|Dorama/);
    let aliases = typeMatch ? typeMatch[0] : 'N/A';

    if (description) {
        details.push({ description, aliases, airdate });
    }

    return details;
}

function extractEpisodes(html) {
    const episodes = [];
    const baseUrl = "https://sololatino.net";

    // Patrón: [E2 E2 Título fecha](https://sololatino.net/serie/slug/temporada-N/episodio-N)
    const epRegex = /\[E(\d+)[^\]]*\]\((https:\/\/sololatino\.net\/serie\/[^\/]+\/temporada-(\d+)\/episodio-(\d+))\)/g;
    let match;
    const seen = new Set();

    while ((match = epRegex.exec(html)) !== null) {
        const href = match[2];
        const season = match[3];
        const epNum = match[4];

        if (seen.has(href)) continue;
        seen.add(href);

        // Número global para ordenar: temporada * 1000 + episodio
        const number = (parseInt(season) - 1) * 1000 + parseInt(epNum);

        episodes.push({
            href,
            number: `${season}x${epNum.padStart(2, '0')}`
        });
    }

    return episodes;
}

async function extractStreamUrl(html) {
    try {
        // El player de SoloLatino carga vía API con el CSRF token
        const csrfMatch = html.match(/meta-csrf-token:\s*([^\n]+)/);
        const csrf = csrfMatch ? csrfMatch[1].trim() : '';

        // Extraer el slug y temporada/episodio de la URL canónica
        const canonicalMatch = html.match(/canonical:\s*(https:\/\/sololatino\.net\/serie\/([^\/]+)\/temporada-(\d+)\/episodio-(\d+))/);
        if (!canonicalMatch) return null;

        const slug = canonicalMatch[2];
        const season = canonicalMatch[3];
        const episode = canonicalMatch[4];

        // Intentar llamar a la API del player
        const apiUrl = `https://sololatino.net/api/episode?serie=${slug}&temporada=${season}&episodio=${episode}`;
        const response = await fetchv2(apiUrl, {
            'Referer': `https://sololatino.net/serie/${slug}/temporada-${season}/episodio-${episode}`,
            'X-CSRF-TOKEN': csrf,
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0'
        });
        const data = await response.text();

        // Buscar m3u8 o embed URL en la respuesta
        const m3u8 = data.match(/["'](https?:\/\/[^"']+\.m3u8[^"']*)['"]/);
        if (m3u8) return m3u8[1];

        const embedUrl = data.match(/["'](https?:\/\/[^"']+(?:embed|player|watch)[^"']*)['"]/);
        if (embedUrl) {
            const embedResponse = await fetchv2(embedUrl[1], {
                'Referer': 'https://sololatino.net/'
            });
            const embedHtml = await embedResponse.text();
            const m3u8Embed = embedHtml.match(/["'](https?:\/\/[^"']+\.m3u8[^"']*)['"]/);
            if (m3u8Embed) return m3u8Embed[1];
        }

        return null;
    } catch (e) {
        return null;
    }
}
