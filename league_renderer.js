const { ipcRenderer } = require('electron');
const fs = require('fs');
const https = require('https');
const path = require('path');

// Close button logic
document.getElementById('close-btn').addEventListener('click', () => {
  ipcRenderer.send('close-app');
});

document.getElementById('back-btn').addEventListener('click', () => {
  window.location.href = 'index.html';
});

// Settings Panel Logic
const settingsBtn = document.getElementById('settings-btn');
const settingsPanel = document.getElementById('settings-panel');
const saveSettingsBtn = document.getElementById('save-settings-btn');

const savedGoal = localStorage.getItem('goalRank') || 'Silver';
document.getElementById('input-goal').value = savedGoal;
document.getElementById('goal-display-title').textContent = `ROAD TO ${savedGoal.toUpperCase()}`;

settingsBtn.addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});

saveSettingsBtn.addEventListener('click', () => {
  const goal = document.getElementById('input-goal').value;
  localStorage.setItem('goalRank', goal);
  
  if (isConnected) {
    document.getElementById('goal-display-title').textContent = `ROAD TO ${goal.toUpperCase()}`;
  }
  settingsPanel.classList.add('hidden');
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
  
  // Reset session baseline when clicking start
  sessionStartLP = null;
  if (isConnected) pollLCUData();
});

// --- LCU Connector Logic ---

let lcuPort = '';
let lcuPassword = '';
let isConnected = false;

// Session baseline variables
let sessionStartLP = null;
let sessionStartWins = null;
let sessionStartLosses = null;

function updateLCUStatus(statusStr) {
    document.getElementById('goal-display-title').textContent = statusStr;
}

// Custom request function bypassing strict SSL
function lcuRequest(endpoint) {
    return new Promise((resolve, reject) => {
        const options = {
            hostname: '127.0.0.1',
            port: lcuPort,
            path: endpoint,
            method: 'GET',
            headers: {
                'Authorization': 'Basic ' + Buffer.from('riot:' + lcuPassword).toString('base64'),
                'Accept': 'application/json'
            },
            rejectUnauthorized: false
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try { resolve(JSON.parse(data)); } 
                    catch (e) { resolve(data); }
                } else {
                    reject(new Error(`Status ${res.statusCode}`));
                }
            });
        });

        req.on('error', e => reject(e));
        req.end();
    });
}

const { exec } = require('child_process');

async function connectToLCU() {
    updateLCUStatus('WAITING FOR LEAGUE...');
    
    setInterval(() => {
        if (isConnected) return;

        let lockfilePath = 'C:\\Riot Games\\League of Legends\\lockfile';

        // Helper function to connect
        const tryConnect = (pathToCheck) => {
            if (fs.existsSync(pathToCheck)) {
                try {
                    const lockfile = fs.readFileSync(pathToCheck, 'utf8');
                    const parts = lockfile.split(':');
                    lcuPort = parts[2];
                    lcuPassword = parts[3];
                    isConnected = true;
                    
                    updateLCUStatus('CONNECTED TO CLIENT');
                    setTimeout(() => {
                        document.getElementById('goal-display-title').textContent = `ROAD TO ${localStorage.getItem('goalRank') || 'SILVER'}`.toUpperCase();
                    }, 2000);

                    pollLCUData();
                    setInterval(pollLCUData, 10000);
                    return true;
                } catch (err) {
                    console.error("Error reading lockfile:", err);
                }
            }
            return false;
        };

        // Try default path first
        if (tryConnect(lockfilePath)) return;

        // Fallback: try to find it dynamically if default fails
        exec('powershell.exe -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'LeagueClientUx.exe\'\\" | Select-Object -ExpandProperty CommandLine"', (err, stdout) => {
            if (err || !stdout) return;
            const match = stdout.match(/--install-directory="([^"]+)"/);
            if (match && match[1]) {
                tryConnect(path.join(match[1], 'lockfile'));
            }
        });
    }, 3000);
}

async function pollLCUData() {
    if (!isConnected) return;
    try {
        // 1. Get Ranked Stats
        const ranked = await lcuRequest('/lol-ranked/v1/current-ranked-stats');
        if (ranked && ranked.queues) {
            const soloQ = ranked.queues.find(q => q.queueType === 'RANKED_SOLO_5x5');
            
            if (soloQ && soloQ.tier && soloQ.tier !== 'NONE') {
                const tier = soloQ.tier;
                const division = soloQ.division;
                const lp = soloQ.leaguePoints;
                const wins = soloQ.wins;
                const losses = soloQ.losses;

                // Initialize baseline
                if (sessionStartLP === null) {
                    sessionStartLP = lp;
                    sessionStartWins = wins;
                    sessionStartLosses = losses;
                }

                // Calculate Session Stats
                const sessionWins = wins - sessionStartWins;
                const sessionLosses = losses - sessionStartLosses;
                let winRate = 0;
                if ((sessionWins + sessionLosses) > 0) {
                    winRate = Math.round((sessionWins / (sessionWins + sessionLosses)) * 100);
                }
                const netLP = lp - sessionStartLP;

                // Update UI
                const formatTier = tier.charAt(0) + tier.slice(1).toLowerCase();
                document.getElementById('current-rank-text').textContent = ['Master', 'Grandmaster', 'Challenger'].includes(formatTier) ? formatTier : `${formatTier} ${division}`;
                document.getElementById('current-lp-text').textContent = `${lp} LP`;
                document.getElementById('rank-img').src = `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/${tier.toLowerCase()}.png`;
                
                document.getElementById('progress-fill').style.width = `${lp}%`;
                document.getElementById('progress-percent').textContent = `${lp}%`;

                document.getElementById('session-record').textContent = `${sessionWins}W • ${sessionLosses}L`;
                document.getElementById('win-rate').textContent = `${winRate}%`;
                
                const netLpEl = document.getElementById('net-lp');
                netLpEl.textContent = netLP > 0 ? `+${netLP}` : netLP;
                netLpEl.className = netLP > 0 ? 'stat-value text-green' : (netLP < 0 ? 'stat-value text-red' : 'stat-value');

                document.getElementById('total-games').textContent = (sessionWins + sessionLosses).toString();
            }
        }

        // 2. Get Match History
        const matchHistory = await lcuRequest('/lol-match-history/v1/products/lol/current-user/matches');
        if (matchHistory && matchHistory.games && matchHistory.games.games) {
            const recentGames = matchHistory.games.games.slice(0, 5);
            
            const container = document.getElementById('match-history-container');
            container.innerHTML = '';

            if (recentGames.length === 0) {
                container.innerHTML = '<span style="font-size: 10px; color: #666;">No games yet</span>';
            } else {
                recentGames.forEach(game => {
                    const participant = game.participants[0]; 
                    const isWin = participant.stats.win;
                    const champId = participant.championId;

                    const div = document.createElement('div');
                    div.className = `match-item ${isWin ? 'win' : 'loss'}`;
                    
                    const imgUrl = `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/${champId}.png`;
                    
                    div.innerHTML = `
                      <img src="${imgUrl}" alt="Champ" onerror="this.src='https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png'">
                      <div class="match-result-badge">${isWin ? 'W' : 'L'}</div>
                    `;
                    container.appendChild(div);
                });
            }
        }
    } catch (err) {
        console.error("Error polling LCU:", err);
    }
}

// Initialization
connectToLCU();
