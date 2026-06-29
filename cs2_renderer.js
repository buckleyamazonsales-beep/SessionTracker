const { ipcRenderer } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

document.getElementById('close-btn').addEventListener('click', () => {
  ipcRenderer.send('close-app');
});

document.getElementById('back-btn').addEventListener('click', () => {
  window.location.href = 'index.html';
});

// Timer Logic
let startTime = null;
let timerInterval = null;

function updateTimer() {
  if (!startTime) return;
  const now = Date.now();
  const diff = now - startTime;
  
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);

  const displayTime = [
    hours.toString().padStart(2, '0'),
    minutes.toString().padStart(2, '0'),
    seconds.toString().padStart(2, '0')
  ].join(':');

  document.getElementById('session-timer').textContent = displayTime;
}

document.getElementById('start-btn').addEventListener('click', (e) => {
  startTime = Date.now();
  timerInterval = setInterval(updateTimer, 1000);
  e.target.classList.add('hidden');
  
  // Reset session wins/losses
  sessionWins = 0;
  sessionLosses = 0;
  updateSessionUI();
});

// --- CS2 GSI Logic ---

let sessionWins = 0;
let sessionLosses = 0;
let matchHistory = [];
let currentPhase = "";
let currentMatchId = ""; // naive way to track if we're in a new match

function updateSessionUI() {
    document.getElementById('session-record').textContent = `${sessionWins}W • ${sessionLosses}L`;
    let winRate = 0;
    const total = sessionWins + sessionLosses;
    if (total > 0) winRate = Math.round((sessionWins / total) * 100);
    document.getElementById('win-rate').textContent = `${winRate}%`;
    document.getElementById('total-games').textContent = total.toString();
}

function updateMatchHistoryUI() {
    const container = document.getElementById('match-history-container');
    container.innerHTML = '';
    
    if (matchHistory.length === 0) {
        container.innerHTML = '<span style="font-size: 10px; color: #666;">No games yet</span>';
        return;
    }

    matchHistory.slice(-5).forEach(match => {
        const div = document.createElement('div');
        div.className = `match-item ${match.isWin ? 'win' : 'loss'}`;
        
        let innerHTML = '';
        if (match.map) {
            const mapImageUrl = `https://raw.githubusercontent.com/MurkyYT/cs2-map-icons/main/images/${match.map}.png`;
            innerHTML += `<img src="${mapImageUrl}" alt="${match.map}" style="width:100%; height:100%; object-fit:cover; opacity:0.6;" />`;
        }
        
        innerHTML += `<div class="match-result-badge" style="width:100%; text-align:center; margin:0;">${match.isWin ? 'W' : 'L'}</div>`;
        div.innerHTML = innerHTML;
        container.appendChild(div);
    });
}

function processGSIData(data) {
    if (data.map) {
        document.getElementById('cs2-status').textContent = 'CONNECTED TO CS2';
        const mapName = data.map.name; // e.g. "de_mirage"
        document.getElementById('map-name').textContent = mapName || 'Unknown Map';
        
        if (mapName) {
            // Update the tiny icon and the full background dynamically
            const mapImageUrl = `https://raw.githubusercontent.com/MurkyYT/cs2-map-icons/main/images/${mapName}.png`;
            document.getElementById('rank-img').src = mapImageUrl;
            
            // Overwrite the background image of the overlay container
            const overlayContainer = document.querySelector('.overlay-container');
            if (overlayContainer) {
                // Ensure the dynamic map image is injected into the ::before styling, or just set it via JS directly
                overlayContainer.style.setProperty('--dynamic-map-bg', `url('${mapImageUrl}')`);
            }
        }
        
        const phase = data.map.phase;
        document.getElementById('match-phase').textContent = phase === 'live' ? 'Match Live' : 'Warmup/End';
        
        let ctScore = data.map.team_ct ? data.map.team_ct.score : 0;
        let tScore = data.map.team_t ? data.map.team_t.score : 0;
        
        // If we have player data, determine which team we are on to order the score "Us - Them"
        if (data.player && data.player.team) {
            if (data.player.team === 'T') {
                document.getElementById('match-score').textContent = `${tScore} - ${ctScore}`;
            } else {
                document.getElementById('match-score').textContent = `${ctScore} - ${tScore}`;
            }
        } else {
            document.getElementById('match-score').textContent = `${ctScore} - ${tScore}`;
        }
        
        // Match End Logic
        if (phase === 'gameover' && currentPhase !== 'gameover') {
            // Match just ended!
            // Extremely naive win calculation: whoever has the most rounds. 
            // Better logic relies on knowing the player's team and if their score >= 13
            if (data.player && data.player.team) {
                const myScore = data.player.team === 'T' ? tScore : ctScore;
                const enemyScore = data.player.team === 'T' ? ctScore : tScore;
                
                if (myScore > enemyScore) {
                    sessionWins++;
                    matchHistory.push({ isWin: true, map: mapName });
                } else if (enemyScore > myScore) {
                    sessionLosses++;
                    matchHistory.push({ isWin: false, map: mapName });
                } // Tie doesn't count as win/loss in this simple logic
                
                updateSessionUI();
                updateMatchHistoryUI();
            }
        }
        currentPhase = phase;
    } else {
        document.getElementById('cs2-status').textContent = 'IN MENUS';
        document.getElementById('map-name').textContent = 'Waiting';
        document.getElementById('match-phase').textContent = 'Main Menu';
        document.getElementById('match-score').textContent = '0 - 0';
    }

    if (data.player && data.player.match_stats && data.provider) {
        // Ensure we only update K/D/A when the data is for the local player,
        // so it doesn't flicker to the enemy's stats during a killcam!
        if (data.player.steamid === data.provider.steamid) {
            const stats = data.player.match_stats;
            document.getElementById('stat-k').textContent = stats.kills || 0;
            document.getElementById('stat-d').textContent = stats.deaths || 0;
            document.getElementById('stat-a').textContent = stats.assists || 0;
            
            document.getElementById('stat-adr').textContent = stats.mvps || 0;
            document.querySelector('#stat-adr').previousElementSibling.textContent = 'MVPs';
        }
    }
}

// Start GSI Server
const server = http.createServer((req, res) => {
    if (req.method === 'POST') {
        let body = '';
        req.on('data', chunk => {
            body += chunk.toString();
        });
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                processGSIData(data);
            } catch (e) {
                console.error("GSI Parse error:", e);
            }
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end('');
        });
    } else {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('CS2 GSI Server Running');
    }
});

const GSI_PORT = 31337;
server.listen(GSI_PORT, '127.0.0.1', () => {
    console.log(`GSI Server listening on port ${GSI_PORT}`);
    installGSIConfig();
});

function installGSIConfig() {
    const configContent = `"gamestate_integration_overlay"
{
    "uri" "http://127.0.0.1:${GSI_PORT}"
    "timeout" "5.0"
    "buffer"  "0.1"
    "throttle" "0.5"
    "heartbeat" "10.0"
    "data"
    {
        "provider"            "1"
        "map"                 "1"
        "round"               "1"
        "player_id"           "1"
        "player_state"        "1"
        "player_weapons"      "1"
        "player_match_stats"  "1"
    }
}`;

    // Attempt to find CS2 dir via registry or common paths
    const commonPaths = [
        'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\csgo\\cfg',
        'D:\\SteamLibrary\\steamapps\\common\\Counter-Strike Global Offensive\\game\\csgo\\cfg'
    ];

    let installed = false;
    for (const p of commonPaths) {
        if (fs.existsSync(p)) {
            const cfgPath = path.join(p, 'gamestate_integration_overlay.cfg');
            fs.writeFileSync(cfgPath, configContent);
            console.log(`Installed GSI config to ${cfgPath}`);
            installed = true;
            break;
        }
    }
    
    if (!installed) {
        console.log("Could not find standard CS2 cfg directory. GSI might not work automatically.");
    }
}

// Initial UI render
updateSessionUI();
updateMatchHistoryUI();
