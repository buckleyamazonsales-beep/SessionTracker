const https = require('https');

https.get('https://www.op.gg/summoners/na/Faker-NA1', res => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
        // Find tier
        const tierMatch = data.match(/class="tier"[^>]*>(.*?)<\/div>/);
        console.log("Tier:", tierMatch ? tierMatch[1] : "Not found");
        
        // Find __NEXT_DATA__
        const nextDataMatch = data.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/);
        if (nextDataMatch) {
            try {
                const json = JSON.parse(nextDataMatch[1]);
                const tier = json.props.pageProps.data.league_stats[0].tier_info.tier;
                const division = json.props.pageProps.data.league_stats[0].tier_info.division;
                const lp = json.props.pageProps.data.league_stats[0].tier_info.lp;
                console.log("JSON Tier:", tier, division, lp);
            } catch (e) {
                console.log("Error parsing JSON");
            }
        }
    });
});
