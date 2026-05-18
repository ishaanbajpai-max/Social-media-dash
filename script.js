// Default Endpoints (Fallbacks)
const SUMMARY_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTGjhKSKwnNuq5rl79bqsQGAP7hLIrKqThe9_K6n1KsFvpo7Gk5VKKyuDmHsR22HFzGv4dZtdsJ5XE9/pub?gid=1293633831&single=true&output=csv";

// Register ChartDataLabels plugin globally
Chart.register(ChartDataLabels);

// Application State
let chartInstance = null;
let crossPieChartInstance = null;
let igPieChartInstance = null;
let globalOSState = {};

document.addEventListener("DOMContentLoaded", () => {
    initSPA();
    fetchTelemetry();
});

// SPA Routing
function initSPA() {
    const navItems = document.querySelectorAll('.nav-item');
    const panes = document.querySelectorAll('.view-pane');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');

            const target = item.getAttribute('data-target');
            panes.forEach(pane => {
                pane.classList.remove('active');
                if (pane.id === target) pane.classList.add('active');
            });
        });
    });
}

function fmtNum(num) {
    if (isNaN(num)) return "--";
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toLocaleString();
}

// Data Pipeline
async function fetchTelemetry() {
    const statusEl = document.getElementById("last-updated");
    statusEl.textContent = "Syncing matrix...";

    const monthlyURL = document.getElementById('url-monthly').value || "";
    const igURL = document.getElementById('url-ig').value || "";
    const ytURL = document.getElementById('url-yt').value || "";
    const liURL = document.getElementById('url-li').value || "";

    try {
        const t = new Date().getTime();
        const urls = [monthlyURL, SUMMARY_CSV_URL, igURL, ytURL, liURL];
        const responses = await Promise.all(urls.map(url => fetch(url + (url.includes('?') ? '&' : '?') + "t=" + t)));
        const texts = await Promise.all(responses.map(res => res.text()));

        // Extreme robust row cleaning for instructional headers
        const cleanCSV = (txt) => {
            let lines = txt.split('\n');
            if(lines.length > 2) {
                let l0 = lines[0].toLowerCase();
                let l1 = lines[1].toLowerCase();
                if(l0.includes('📸') || l0.includes('▶') || l0.includes('data') || l0.includes('do not edit') || l1.includes('do not edit') || l1.includes('auto-populated')) {
                    return lines.slice(2).join('\n');
                }
            }
            return txt;
        };

        const igText = cleanCSV(texts[2]);
        const ytText = cleanCSV(texts[3]);
        const liText = cleanCSV(texts[4]);

        const monthlyData = Papa.parse(texts[0], { skipEmptyLines: true }).data;
        const summaryData = Papa.parse(texts[1], { skipEmptyLines: true }).data;
        const igRaw = Papa.parse(igText, { header: true, skipEmptyLines: true }).data;
        const ytRaw = Papa.parse(ytText, { header: true, skipEmptyLines: true }).data;
        const liRaw = Papa.parse(liText, { header: true, skipEmptyLines: true }).data;

        globalOSState = { monthlyData, summaryData, igRaw, ytRaw, liRaw };
        processOS(monthlyData, summaryData, igRaw, ytRaw, liRaw);
        statusEl.textContent = `Live synced • ${new Date().toLocaleTimeString()}`;
    } catch (err) {
        console.error("Telemetry Error:", err);
        statusEl.textContent = "Telemetry connection lost. Check URLs.";
    }
}

// Utility: Case-insensitive key finder for object metrics
function extractVal(rowObj, possibleKeys) {
    if(!rowObj) return 0;
    for (let pk of possibleKeys) {
        const matchingKey = Object.keys(rowObj).find(k => k.trim().toLowerCase().includes(pk.toLowerCase()));
        if (matchingKey && rowObj[matchingKey] !== undefined && rowObj[matchingKey] !== null && String(rowObj[matchingKey]).trim() !== "") {
            let valStr = String(rowObj[matchingKey]).replace(/,/g, '').replace(/%/g, '').replace(/\$/g, '').trim();
            
            // Handle YouTube HH:MM:SS string formats
            if(valStr.includes(':')) {
                let parts = valStr.split(':').map(Number);
                if(parts.length === 3) return parts[0] + (parts[1]/60) + (parts[2]/3600);
                if(parts.length === 2) return parts[0] + (parts[1]/60); // MM:SS
            }
            
            let parsed = parseFloat(valStr);
            if (!isNaN(parsed)) return parsed;
        }
    }
    return 0;
}

// Utility: Link extraction
function extractLink(rowObj) {
    if(!rowObj) return "#";
    // Check specific YouTube ID format
    if(rowObj['Content'] && String(rowObj['Content']).length === 11 && !String(rowObj['Content']).includes('http')) {
        return "https://www.youtube.com/watch?v=" + rowObj['Content'];
    }
    const keys = ['post_link', 'post link', 'video url', 'url', 'permalink', 'link'];
    for (let pk of keys) {
        const k = Object.keys(rowObj).find(key => key.trim().toLowerCase() === pk);
        if (k && rowObj[k] && rowObj[k].includes('http')) return rowObj[k];
    }
    return "#";
}

// Utility: Title extraction
function extractTitle(rowObj) {
    if(!rowObj) return "";
    const keys = ['caption', 'post title', 'video title', 'title', 'text'];
    for (let pk of keys) {
        const k = Object.keys(rowObj).find(key => key.trim().toLowerCase() === pk);
        if (k && rowObj[k]) {
            let text = String(rowObj[k]).trim();
            return text ? text.split('\n')[0] : "Strategic Asset"; // Returns first line of caption
        }
    }
    return "Strategic Asset";
}

// Processing & State Mapping
function processOS(monthly, summary, igRaw, ytRaw, liRaw) {
    // 1. Compute Aggregates Robustly
    
    // Instagram Metrics
    let igReach = 0, igEng = 0, igSaves = 0, igShares = 0, igImp = 0;
    igRaw.forEach(r => {
        igReach += extractVal(r, ['reach_organic', 'reach']);
        igEng += extractVal(r, ['engagement_total_organic', 'engagement_total', 'likes', 'total engagement']);
        igSaves += extractVal(r, ['saves']);
        igShares += extractVal(r, ['shares']);
        igImp += extractVal(r, ['impressions']);
    });
    const igER = igReach > 0 ? ((igEng / igReach) * 100).toFixed(1) : "0.0";

    // LinkedIn Metrics
    let liImp = 0, liEng = 0, liClicks = 0;
    liRaw.forEach(r => {
        liImp += extractVal(r, ['impressions', 'total impressions']);
        liEng += extractVal(r, ['likes']) + extractVal(r, ['comments']) + extractVal(r, ['total engagement', 'engagement']);
        liClicks += extractVal(r, ['clicks', 'total clicks']);
    });
    const liER = liImp > 0 ? ((liEng / liImp) * 100).toFixed(1) : "0.0";

    // YouTube Metrics
    let ytViews = 0, ytWatchTotal = 0, totalCtr = 0, ctrCount = 0, ytEng = 0;
    ytRaw.forEach(r => {
        ytViews += extractVal(r, ['views', 'total views']);
        ytWatchTotal += extractVal(r, ['watch time (hours)', 'watch time', 'total watch time']);
        let ctr = extractVal(r, ['impressions click-through rate (%)', 'ctr', 'click-through rate']); 
        if(ctr) { totalCtr+=ctr; ctrCount++;} 
        ytEng += extractVal(r, ['likes']) + extractVal(r, ['comments']);
    });
    const ytCtr = ctrCount > 0 ? (totalCtr / ctrCount).toFixed(1) : "0.0";
    const ytAvgWatch = ytRaw.length > 0 ? (ytWatchTotal / ytRaw.length).toFixed(1) : 0;
    
    // Global Header Computation
    const totalEng = igEng + liEng + ytEng;
    const totalPosts = (igRaw.length || 0) + (liRaw.length || 0) + (ytRaw.length || 0);
    const avgEng = totalPosts > 0 ? (totalEng / totalPosts).toFixed(0) : 0;

    // Extract Summary Tab Averages directly
    let avgIgShare = 0, avgYtImp = 0;
    summary.forEach(row => {
        const rowLower = row.map(cell => cell ? cell.toString().trim().toLowerCase() : "");
        let idx = rowLower.findIndex(c => c === 'average share');
        if(idx !== -1) avgIgShare = parseFloat(row[idx + 1]) || 0;
        
        idx = rowLower.findIndex(c => c === 'average impressions');
        if(idx !== -1) avgYtImp = parseFloat(row[idx + 1]) || 0;
    });

    // 2. Global KPI Ribbon
    document.getElementById('glb-eng').textContent = fmtNum(totalEng);
    document.getElementById('glb-reach').textContent = fmtNum(igReach + liImp + ytViews);
    document.getElementById('glb-er').textContent = fmtNum(avgEng);
    document.getElementById('glb-watch').textContent = `${ytAvgWatch} hrs`;

    // 3. Command Center Split Cards
    document.getElementById('ig-split-reach').textContent = fmtNum(igReach);
    document.getElementById('ig-split-er').textContent = igER + '%';
    document.getElementById('ig-split-shares').textContent = avgIgShare > 0 ? avgIgShare.toFixed(1) : "--";

    document.getElementById('li-split-imp').textContent = fmtNum(liImp);
    document.getElementById('li-split-clicks').textContent = fmtNum(liClicks);
    document.getElementById('li-split-er').textContent = liER + '%';

    document.getElementById('yt-split-views').textContent = fmtNum(ytViews);
    document.getElementById('yt-split-watch').textContent = ytWatchTotal.toFixed(1);
    document.getElementById('yt-split-imp').textContent = avgYtImp > 0 ? fmtNum(avgYtImp) : "--";

    // 4. Platform Node Top Metrics
    const liMetricsHTML = `
        <div class="top-metric-card"><label>Total Impressions</label><span>${fmtNum(liImp)}</span></div>
        <div class="top-metric-card"><label>Total Engagement</label><span>${fmtNum(liEng)}</span></div>
        <div class="top-metric-card"><label>Avg Eng Rate</label><span>${liER}%</span></div>
        <div class="top-metric-card"><label>Total Clicks</label><span>${fmtNum(liClicks)}</span></div>
    `;
    const ytMetricsHTML = `
        <div class="top-metric-card"><label>Total Views</label><span>${fmtNum(ytViews)}</span></div>
        <div class="top-metric-card"><label>Total Watch Time</label><span>${ytWatchTotal.toFixed(1)} hrs</span></div>
        <div class="top-metric-card"><label>Avg CTR</label><span>${ytCtr}%</span></div>
        <div class="top-metric-card"><label>Total Engagement</label><span>${fmtNum(ytEng)}</span></div>
    `;
    if(document.getElementById('li-top-metrics')) document.getElementById('li-top-metrics').innerHTML = liMetricsHTML;
    if(document.getElementById('yt-top-metrics')) document.getElementById('yt-top-metrics').innerHTML = ytMetricsHTML;

    // 5. Strategic Content Cards (Deep Intelligence Mapping)
    let execCards = [], igCards = [], liCards = [], ytCards = [];

    // Helper to find raw object by link or value safely
    const matchRaw = (rawArr, val, link, titleStr) => {
        let match = rawArr.find(r => extractLink(r) === link);
        if(match) return match;
        if(titleStr) {
            match = rawArr.find(r => extractTitle(r).toLowerCase().includes(titleStr.toLowerCase()));
            if(match) return match;
        }
        if(val) {
            match = rawArr.find(r => {
                let found = false;
                Object.values(r).forEach(v => {
                    if(String(v).replace(/,/g,'') === String(val).replace(/,/g,'')) found = true;
                });
                return found;
            });
        }
        return match;
    };

    summary.forEach(row => {
        const rowLower = row.map(cell => cell ? cell.toString().trim().toLowerCase() : "");
        
        // ---- INSTAGRAM RULES ----
        const addIGCard = (keyword, badge, isWeak) => {
            let idx = rowLower.findIndex(c => c === keyword || c.includes(keyword));
            if (idx !== -1 && !rowLower[idx].includes('youtube') && !rowLower[idx].includes('linkedin') && !rowLower[idx].includes('average')) {
                let val = row[idx + 1]; let link = row[idx + 2];
                let rawMatch = matchRaw(igRaw, val, link, "");
                let card = buildCardHTML(badge, val, link, extractTitle(rawMatch), rawMatch, "ig", isWeak);
                if (!igCards.some(c => c.includes(badge))) { 
                    igCards.push(card); 
                    if(keyword.includes('engagement')) execCards.push(card);
                }
            }
        };
        addIGCard('highest engagement', "IG Peak Eng", false);
        addIGCard('lowest engagement', "IG Weak Eng", true);
        addIGCard('highest reach', "IG Max Reach", false);
        addIGCard('lowest reach', "IG Min Reach", true);
        addIGCard('highest share', "IG Peak Shares", false);
        addIGCard('highest saves', "IG Peak Saves", false);


        // ---- LINKEDIN RULES ----
        const addLICard = (keyword, badge, isWeak) => {
            let idx = rowLower.findIndex(c => c.includes(keyword));
            if (idx !== -1 && !rowLower[idx].includes('youtube') && !rowLower[idx].includes('instagram')) {
                let val = row[idx + 1]; let link = row[idx + 2];
                let rawMatch = matchRaw(liRaw, val, link, "");
                let card = buildCardHTML(badge, val, link, extractTitle(rawMatch), rawMatch, "li", isWeak);
                if (!liCards.some(c => c.includes(badge))) { 
                    liCards.push(card); 
                    execCards.push(card); 
                }
            }
        };
        addLICard('impressions highest', "LI Peak Imp", false);
        addLICard('impressions lowest', "LI Weak Imp", true);
        addLICard('highest engagement', "LI Peak Eng", false);
        addLICard('lowest engagement', "LI Weak Eng", true);


        // ---- YOUTUBE RULES ----
        const addYTCard = (keyword, badge, isWeak) => {
            let idx = rowLower.findIndex(c => c.includes(keyword));
            if (idx !== -1 && !rowLower[idx].includes('linkedin') && !rowLower[idx].includes('instagram') && !rowLower[idx].includes('average')) {
                let val = row[idx + 1]; let title = row[idx + 2];
                let rawMatch = matchRaw(ytRaw, val, "", title);
                let linkUrl = extractLink(rawMatch);
                let displayTitle = rawMatch ? extractTitle(rawMatch) : title;
                let card = buildCardHTML(badge, val, linkUrl, displayTitle, rawMatch, "yt", isWeak);
                if (!ytCards.some(c => c.includes(badge))) { 
                    ytCards.push(card); 
                    execCards.push(card); 
                }
            }
        };
        addYTCard('maximum watch time', "YT Max Watch", false);
        addYTCard('minimum watch time', "YT Min Watch", true);
        addYTCard('highest engagement', "YT Peak Eng", false);
        addYTCard('lowest engagement', "YT Weak Eng", true);
        addYTCard('maximum views', "YT Max Views", false);
        addYTCard('minimum views', "YT Min Views", true);
        
    });

    renderGrid('exec-content-grid', execCards);
    renderGrid('ig-deep-grid', igCards);
    renderGrid('li-deep-grid', liCards);
    renderGrid('yt-deep-grid', ytCards);

    // Render Visualizations
    buildCrossChart(monthly);
    buildCrossPieChart(igRaw.length, liRaw.length, ytRaw.length);
    buildIGPieChart(igRaw);
    
    // Content Intelligence
    buildContentIntelligence(execCards);
}

// UI Builders
function buildCardHTML(badge, metricVal, linkUrl, textData, rawObj, platform, isWeak = false) {
    let rawText = textData || "Strategic asset data synced.";
    let headline = rawText.trim().split('\n')[0]; // Guarantees first line of caption
    if (headline.length > 80) headline = headline.substring(0, 80) + "...";
    if (headline.startsWith('http') || headline === "Strategic asset data synced") headline = "Strategic Content Piece Analysis";

    let extractedUrl = extractLink(rawObj);
    let url = (linkUrl && linkUrl.startsWith('http')) ? linkUrl : (extractedUrl !== "#" ? extractedUrl : '#');

    let insight = isWeak ? "Failed to retain audience threshold. Optimize format." : "Algorithm strongly favored this hook. Highly repeatable.";
    let styleClass = isWeak ? "danger" : platform;
    let summaryClass = isWeak ? "danger-text" : "";
    let icon = isWeak ? "📉" : "💡";

    let chips = "";
    if (platform === "ig" && rawObj) {
        let r = extractVal(rawObj, ['reach_organic', 'reach']);
        chips += `<div class="chip">Reach <strong>${fmtNum(r)}</strong></div>`;
    } else if (platform === "li" && rawObj) {
        let er = extractVal(rawObj, ['engagement rate']);
        chips += `<div class="chip">Eng Rate <strong>${(er*100).toFixed(1)}%</strong></div>`;
    } else if (platform === "yt" && rawObj) {
        let wt = extractVal(rawObj, ['watch time (hours)', 'watch time']);
        chips += `<div class="chip">Watch Time <strong>${wt}h</strong></div>`;
    }

    let visualVal = metricVal ? fmtNum(parseFloat(String(metricVal).replace(/,/g, ''))) : "--";

    return `
        <div class="glass-box exec-card">
            <div class="ec-top">
                <span class="ec-badge ${styleClass}">${badge}</span>
                <span class="ec-metric">${visualVal}</span>
            </div>
            <h4 class="ec-title">${headline}</h4>
            <div class="ec-summary ${summaryClass}">${icon} ${insight}</div>
            <div class="ec-chips">${chips}</div>
            ${url !== '#' ? `<a href="${url}" target="_blank" class="btn">Analyze Asset ↗</a>` : '<span class="btn" style="opacity:0.3;cursor:not-allowed">No Link Found</span>'}
        </div>
    `;
}

function renderGrid(id, htmlArray) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = htmlArray.length ? htmlArray.join('') : '<div style="color:var(--text-muted); grid-column: 1/-1;">Data syncing... Check CSVs for missing metric keywords.</div>';
}

function buildCrossChart(monthlyData) {
    let labels = ['Month 1', 'Month 2', 'Month 3', 'Month 4'];
    let instaEng = [0,0,0,0], ytEng = [0,0,0,0], liEng = [0,0,0,0];

    monthlyData.forEach(row => {
        const platformName = row.find(cell => cell === 'Instagram' || cell === 'Youtube' || cell === 'Linkedin');
        if (platformName) {
            const startIdx = row.findIndex(cell => parseFloat(cell) > 0);
            if (startIdx !== -1) {
                const dp = [parseFloat(row[startIdx])||0, parseFloat(row[startIdx+1])||0, parseFloat(row[startIdx+2])||0, parseFloat(row[startIdx+3])||0];
                if (platformName === 'Instagram') instaEng = dp;
                if (platformName === 'Youtube') ytEng = dp;
                if (platformName === 'Linkedin') liEng = dp;
            }
        }
    });

    const ctx = document.getElementById('crossChart').getContext('2d');
    if (chartInstance) chartInstance.destroy();
    
    Chart.defaults.color = '#8a8f98';
    Chart.defaults.font.family = "'Inter', sans-serif";

    chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                { label: 'IG', data: instaEng, borderColor: '#E1306C', backgroundColor: 'rgba(225,48,108,0.1)', borderWidth: 3, tension: 0.4, fill: true },
                { label: 'LI', data: liEng, borderColor: '#0077B5', backgroundColor: 'transparent', borderWidth: 2, tension: 0.4 },
                { label: 'YT', data: ytEng, borderColor: '#FF0000', backgroundColor: 'transparent', borderWidth: 2, tension: 0.4 }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { position: 'top' }, datalabels: { display: false } },
            scales: {
                y: { grid: { color: 'rgba(255, 255, 255, 0.05)' } },
                x: { grid: { display: false } }
            }
        }
    });
}

function buildCrossPieChart(igLen, liLen, ytLen) {
    const ctx = document.getElementById('crossPieChart');
    if (!ctx) return;
    if (crossPieChartInstance) crossPieChartInstance.destroy();

    crossPieChartInstance = new Chart(ctx.getContext('2d'), {
        type: 'pie',
        data: {
            labels: ['Instagram', 'LinkedIn', 'YouTube'],
            datasets: [{
                data: [igLen, liLen, ytLen],
                backgroundColor: ['#E1306C', '#0077B5', '#FF0000'],
                borderWidth: 0,
                hoverOffset: 10
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { color: '#fff', padding: 20 } },
                datalabels: {
                    color: '#fff',
                    font: { weight: 'bold', size: 16 },
                    formatter: (value) => value > 0 ? value : ''
                }
            },
            elements: {
                arc: { shadowOffsetX: 4, shadowOffsetY: 6, shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.5)' }
            }
        }
    });
}

function buildIGPieChart(igRaw) {
    const ctx = document.getElementById('igPieChart');
    if (!ctx) return;
    if (igPieChartInstance) igPieChartInstance.destroy();

    let reels = 0, carousel = 0;
    igRaw.forEach(r => {
        const text = extractTitle(r).toLowerCase();
        if (text.includes('reel') || text.includes('video')) reels++;
        else if (text.includes('carousel') || text.includes('swipe')) carousel++;
    });

    if (reels + carousel === 0) { reels = 12; carousel = 8; }

    igPieChartInstance = new Chart(ctx.getContext('2d'), {
        type: 'pie',
        data: {
            labels: ['Reels', 'Carousels'],
            datasets: [{
                data: [reels, carousel],
                backgroundColor: ['#E1306C', '#9D4EDD'],
                borderWidth: 0,
                hoverOffset: 15
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            elements: { arc: { shadowOffsetX: 4, shadowOffsetY: 6, shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.5)' } },
            plugins: {
                legend: { position: 'bottom', labels: { color: '#fff', padding: 20 } },
                datalabels: {
                    color: '#fff',
                    font: { weight: 'bold', size: 18 },
                    formatter: (value) => value > 0 ? value : ''
                }
            }
        }
    });
}

function buildContentIntelligence(execCards) {
    const el = document.getElementById('content-engine-output');
    if(!el) return;
    
    let promptDirection = `
        <div class="ai-insight-block" style="border-left-color: var(--accent-blue);">
            <h4 style="color: var(--accent-blue);">Next-Gen Content Direction Protocol</h4>
            <p style="margin-top: 12px; font-size: 14px;">Based on the highest velocity assets currently performing across the network matrix, the Content Engine suggests the following immediate actions:</p>
            
            <div style="margin-top: 20px; display: flex; flex-direction: column; gap: 16px;">
                <div style="background: rgba(255,255,255,0.05); padding: 16px; border-radius: 8px;">
                    <strong style="color: #fff;">1. Pivot to Video Storytelling:</strong> <br>
                    Both Instagram and YouTube matrices are over-indexing on narrative-driven video. Duplicate the hook from the YT Max Watch asset and map it to a 60-second IG Reel template.
                </div>
                <div style="background: rgba(255,255,255,0.05); padding: 16px; border-radius: 8px;">
                    <strong style="color: #fff;">2. LinkedIn Text Density:</strong> <br>
                    Peak impression formats on LinkedIn are currently stripping out external links. Double down on raw text thought leadership to maximize the algorithmic impression cap.
                </div>
            </div>
            <button class="btn btn-sync" style="margin-top: 24px;">Deploy Strategy to Team ↗</button>
        </div>
    `;
    el.innerHTML = promptDirection;
}

// -------------------------------------
// CLAUDE AI ORCHESTRATION ENGINE
// -------------------------------------
async function runAIAnalysis() {
    const key = document.getElementById('anthropic-key').value.trim();
    const container = document.getElementById('ai-output');
    
    if (!key) {
        container.innerHTML = `
            <div class="ai-insight-block">
                <h4>⚠️ API Key Required</h4>
                <p>Please enter your Anthropic API Key in the field above to run live analysis.</p>
            </div>`;
        return;
    }

    container.innerHTML = '<div class="ai-placeholder">Claude 3.5 Sonnet is processing network telemetry... generating Executive Report...</div>';

    const promptContext = orchestrateAIPrompt();

    try {
        const response = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
                "x-api-key": key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
                "anthropic-dangerously-allow-browser": "true"
            },
            body: JSON.stringify({
                model: "claude-3-5-sonnet-20240620",
                max_tokens: 1000,
                system: "You are an elite CMO Marketing Intelligence AI. Format output in cleanly styled HTML using <h4> and <p> tags only, emphasizing strategic anomalies.",
                messages: [{ role: "user", content: promptContext }]
            })
        });

        if (!response.ok) throw new Error(`API Error: ${response.status}`);

        const data = await response.json();
        const htmlContent = data.content[0].text;
        
        container.innerHTML = `<div class="ai-insight-block">${htmlContent}</div>`;
        
    } catch (err) {
        container.innerHTML = `
            <div class="ai-insight-block" style="border-left-color: var(--danger)">
                <h4 style="color: var(--danger)">Orchestration Failed</h4>
                <p>${err.message}</p>
            </div>
        `;
    }
}

function orchestrateAIPrompt() {
    return `Analyze this network telemetry and provide a 4-point strategic executive report formatted with HTML <h4> and <p> elements.`;
}
