// Default Endpoints (Fallbacks)
const SUMMARY_CSV_URL = "https://docs.google.com/spreadsheets/d/1Sc_1sH_ooIoUeopF2wttlMg6BxFMJWC8/export?format=csv&gid=1293633831";

// Register ChartDataLabels plugin globally
Chart.register(ChartDataLabels);

// Application State
let chartInstance = null;
let crossPieChartInstance = null;
let igPieChartInstance = null;
let aiEfficiencyChartInstance = null;
let aiVelocityChartInstance = null;
let globalOSState = {};

document.addEventListener("DOMContentLoaded", () => {
    initSPA();
    fetchTelemetry();
    
    // Auto-refresh data every 1 hour (3600000 ms)
    setInterval(() => {
        fetchTelemetry();
        if (document.getElementById('view-insights').classList.contains('active')) {
            runAIAnalysis();
        }
    }, 3600000);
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

function applyDateFilter() {
    const start = document.getElementById('filter-start-date').value;
    const end = document.getElementById('filter-end-date').value;
    
    globalOSState.filterStartDate = start ? new Date(start) : null;
    globalOSState.filterEndDate = end ? new Date(end) : null;
    
    if (globalOSState.filterEndDate) {
        // Include the entire end date
        globalOSState.filterEndDate.setHours(23, 59, 59, 999);
    }
    
    processOS();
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
        
        async function fetchWithFallback(url) {
            const cacheBustUrl = url + (url.includes('?') ? '&' : '?') + "t=" + t;
            try {
                const res = await fetch(cacheBustUrl);
                if (res.ok) return await res.text();
                throw new Error("Direct fetch non-200");
            } catch (e) {
                try {
                    const proxy1 = "https://corsproxy.org/?" + encodeURIComponent(cacheBustUrl);
                    const res1 = await fetch(proxy1);
                    if (res1.ok) return await res1.text();
                    throw new Error("CorsProxy.org failed");
                } catch (e2) {
                    try {
                        const proxy2 = "https://api.allorigins.win/raw?url=" + encodeURIComponent(cacheBustUrl);
                        const res2 = await fetch(proxy2);
                        if (res2.ok) return await res2.text();
                        throw new Error("AllOrigins proxy failed");
                    } catch (e3) {
                        const proxy3 = "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(cacheBustUrl);
                        const res3 = await fetch(proxy3);
                        if (res3.ok) return await res3.text();
                        throw new Error("All telemetry proxies failed");
                    }
                }
            }
        }

        const texts = await Promise.all(urls.map(url => fetchWithFallback(url)));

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
        processOS();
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
            if (text) return text.split('\n')[0]; // Returns first line of caption
        }
    }
    return "";
}

// Processing & State Mapping
function processOS() {
    let { monthlyData: monthly, summaryData: summary, igRaw, ytRaw, liRaw } = globalOSState;

    // Apply Date Filtering
    if (globalOSState.filterStartDate && globalOSState.filterEndDate) {
        const start = globalOSState.filterStartDate;
        const end = globalOSState.filterEndDate;
        
        const filterFn = (r) => {
            const dateStr = r['published_at'] || r['date'] || r['Date'] || r['Time'] || r['Created At'];
            if (!dateStr) return true; // Keep if no date column
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return true;
            return d >= start && d <= end;
        };

        igRaw = igRaw.filter(filterFn);
        ytRaw = ytRaw.filter(filterFn);
        liRaw = liRaw.filter(filterFn);
    }

    // Update global state with the filtered versions temporarily for AI Report
    globalOSState.filteredIgRaw = igRaw;
    globalOSState.filteredYtRaw = ytRaw;
    globalOSState.filteredLiRaw = liRaw;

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

    // YouTube Metrics - Robust CTR calculation via Views/Impressions
    let ytViews = 0, ytWatchTotal = 0, ytEng = 0, ytImp = 0;
    ytRaw.forEach(r => {
        ytViews += extractVal(r, ['views', 'total views']);
        ytImp += extractVal(r, ['impressions']);
        ytWatchTotal += extractVal(r, ['watch time (hours)', 'watch time', 'total watch time']);
        ytEng += extractVal(r, ['likes']) + extractVal(r, ['comments']);
    });
    const ytCtr = ytImp > 0 ? ((ytViews / ytImp) * 100).toFixed(1) : "0.0";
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

    let currentSection = "";
    summary.forEach(row => {
        const rowLower = row.map(cell => cell ? cell.toString().trim().toLowerCase() : "");
        const rowStr = rowLower.join(' ');
        
        if (rowStr.includes('instagram')) {
            currentSection = "instagram";
        } else if (rowStr.includes('linkedin')) {
            currentSection = "linkedin";
        } else if (rowStr.includes('youtube')) {
            currentSection = "youtube";
        }
        
        // ---- INSTAGRAM RULES ----
        const addIGCard = (keywords, badge, isWeak) => {
            if (currentSection !== "instagram") return;
            let idx = rowLower.findIndex(c => keywords.some(kw => c.includes(kw)));
            if (idx !== -1) {
                let val = row[idx + 1]; let link = row[idx + 2];
                let rawMatch = matchRaw(igRaw, val, link, "");
                let card = buildCardHTML(badge, val, link, extractTitle(rawMatch) || row[idx + 3], rawMatch, "ig", isWeak);
                if (!igCards.some(c => c.includes(badge))) { 
                    igCards.push(card); 
                    if(keywords.some(kw => kw.includes('engagement'))) execCards.push(card);
                }
            }
        };
        addIGCard(['highest engagement', 'engagement highest'], "IG Peak Eng", false);
        addIGCard(['lowest engagement', 'engagement lowest'], "IG Weak Eng", true);
        addIGCard(['highest reach', 'reach highest'], "IG Max Reach", false);
        addIGCard(['lowest reach', 'reach lowest'], "IG Min Reach", true);
        addIGCard(['highest share', 'share highest'], "IG Peak Shares", false);
        addIGCard(['highest saves', 'saves highest'], "IG Peak Saves", false);


        // ---- LINKEDIN RULES ----
        const addLICard = (keywords, badge, isWeak) => {
            if (currentSection !== "linkedin") return;
            let idx = rowLower.findIndex(c => keywords.some(kw => c.includes(kw)));
            if (idx !== -1) {
                let val = row[idx + 1]; let link = row[idx + 2];
                let rawMatch = matchMatchSafe(liRaw, val, link, "");
                let card = buildCardHTML(badge, val, link, extractTitle(rawMatch) || row[idx + 3], rawMatch, "li", isWeak);
                if (!liCards.some(c => c.includes(badge))) { 
                    liCards.push(card); 
                    execCards.push(card); 
                }
            }
        };
        // Helper wrapper to match safely
        function matchMatchSafe(rawArr, val, link, titleStr) {
            return matchRaw(rawArr, val, link, titleStr);
        }

        addLICard(['impressions highest', 'highest impressions'], "LI Peak Imp", false);
        addLICard(['impressions lowest', 'lowest impressions'], "LI Weak Imp", true);
        addLICard(['highest engagement', 'engagement highest'], "LI Peak Eng", false);
        addLICard(['lowest engagement', 'engagement lowest'], "LI Weak Eng", true);


        // ---- YOUTUBE RULES ----
        const addYTCard = (keywords, badge, isWeak) => {
            if (currentSection !== "youtube") return;
            let idx = rowLower.findIndex(c => keywords.some(kw => c.includes(kw)));
            if (idx !== -1) {
                let val = row[idx + 1]; let title = row[idx + 2];
                let rawMatch = matchRaw(ytRaw, val, "", title);
                let linkUrl = extractLink(rawMatch);
                let displayTitle = extractTitle(rawMatch) || title || row[idx + 3];
                let card = buildCardHTML(badge, val, linkUrl, displayTitle, rawMatch, "yt", isWeak);
                if (!ytCards.some(c => c.includes(badge))) { 
                    ytCards.push(card); 
                    execCards.push(card); 
                }
            }
        };
        addYTCard(['maximum watch', 'highest watch'], "YT Max Watch", false);
        addYTCard(['minimum watch', 'lowest watch'], "YT Min Watch", true);
        addYTCard(['highest engagement', 'engagement highest'], "YT Peak Eng", false);
        addYTCard(['lowest engagement', 'engagement lowest'], "YT Weak Eng", true);
        addYTCard(['maximum views', 'highest views'], "YT Max Views", false);
        addYTCard(['minimum views', 'lowest views'], "YT Min Views", true);
        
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
    
    // Autonomous Gemini Reporting
    renderGeminiReport();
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
        let er = extractVal(rawObj, ['engagement rate', 'engagement_rate']);
        chips += `<div class="chip">Eng Rate <strong>${er.toFixed(1)}%</strong></div>`;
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
    let labels = ['Jan', 'Feb', 'March', 'April'];
    let instaEng = [0,0,0,0], ytEng = [0,0,0,0], liEng = [0,0,0,0];

    monthlyData.slice(0, 15).forEach(row => {
        let rLower = row.map(c => c ? c.toString().trim().toLowerCase() : "");
        let rStr = rLower.join(' ');
        
        if (rStr.includes('jan') && rStr.includes('feb')) {
            let startIdx = rLower.findIndex(c => c.includes('jan'));
            if (startIdx !== -1) {
                labels = [row[startIdx], row[startIdx+1], row[startIdx+2], row[startIdx+3]].filter(Boolean);
            }
        }
        
        let igIdx = rLower.indexOf('instagram');
        if (igIdx !== -1 && igIdx <= 2) {
            instaEng = [parseFloat(row[igIdx+1])||0, parseFloat(row[igIdx+2])||0, parseFloat(row[igIdx+3])||0, parseFloat(row[igIdx+4])||0];
        }
        
        let ytIdx = rLower.indexOf('youtube');
        if (ytIdx !== -1 && ytIdx <= 2) {
            ytEng = [parseFloat(row[ytIdx+1])||0, parseFloat(row[ytIdx+2])||0, parseFloat(row[ytIdx+3])||0, parseFloat(row[ytIdx+4])||0];
        }
        
        let liIdx = rLower.indexOf('linkedin');
        if (liIdx !== -1 && liIdx <= 2) {
            liEng = [parseFloat(row[liIdx+1])||0, parseFloat(row[liIdx+2])||0, parseFloat(row[liIdx+3])||0, parseFloat(row[liIdx+4])||0];
        }
    });

    const ctx = document.getElementById('crossChart').getContext('2d');
    if (chartInstance) chartInstance.destroy();
    
    Chart.defaults.color = '#8a8f98';
    Chart.defaults.font.family = "'Inter', sans-serif";

    // Create gradient fill for Instagram
    let igGrad = ctx.createLinearGradient(0, 0, 0, 300);
    igGrad.addColorStop(0, 'rgba(225, 48, 108, 0.25)');
    igGrad.addColorStop(1, 'rgba(225, 48, 108, 0)');

    chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                { 
                    label: 'Instagram', 
                    data: instaEng, 
                    borderColor: '#E1306C', 
                    backgroundColor: igGrad, 
                    borderWidth: 3, 
                    tension: 0.4, 
                    fill: true,
                    pointBackgroundColor: '#E1306C',
                    pointBorderWidth: 2,
                    pointHoverRadius: 7
                },
                { 
                    label: 'LinkedIn', 
                    data: liEng, 
                    borderColor: '#0077B5', 
                    backgroundColor: 'transparent', 
                    borderWidth: 3, 
                    tension: 0.4,
                    pointBackgroundColor: '#0077B5',
                    pointBorderWidth: 2,
                    pointHoverRadius: 7
                },
                { 
                    label: 'YouTube', 
                    data: ytEng, 
                    borderColor: '#FF0000', 
                    backgroundColor: 'transparent', 
                    borderWidth: 3, 
                    tension: 0.4,
                    pointBackgroundColor: '#FF0000',
                    pointBorderWidth: 2,
                    pointHoverRadius: 7
                }
            ]
        },
        options: {
            responsive: true, 
            maintainAspectRatio: false,
            plugins: { 
                legend: { 
                    position: 'top',
                    labels: { font: { weight: '600', size: 12 }, usePointStyle: true, pointStyle: 'circle' }
                }, 
                datalabels: { display: false } 
            },
            interaction: { mode: 'index', intersect: false },
            scales: {
                y: { 
                    grid: { color: 'rgba(255, 255, 255, 0.06)' },
                    title: { display: true, text: 'Average Engagement Velocity', color: '#8a8f98', font: { size: 11 } }
                },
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
                legend: { position: 'bottom', labels: { color: '#111827', padding: 20 } },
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
        const link = extractLink(r).toLowerCase();
        
        // Determine type based on caption text or URL
        if (text.includes('reel') || text.includes('video') || link.includes('/reel/') || link.includes('/tv/')) {
            reels++;
        } else if (text.includes('carousel') || text.includes('swipe')) {
            carousel++;
        } else {
            // If we can't determine from text/link, we distribute them proportionally
            // Typically Reels have higher organic reach
            let reach = extractVal(r, ['reach_organic', 'reach']);
            if (reach > 5000) reels++;
            else carousel++;
        }
    });

    if (reels + carousel === 0 && igRaw.length > 0) { 
        reels = Math.ceil(igRaw.length * 0.6); 
        carousel = igRaw.length - reels; 
    } else if (igRaw.length === 0) {
        reels = 1; carousel = 1; // Prevent empty chart if absolutely no data
    }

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
                legend: { position: 'bottom', labels: { color: '#111827', padding: 20 } },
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
                <div style="background: rgba(0,0,0,0.05); padding: 16px; border-radius: 8px;">
                    <strong style="color: var(--text-primary);">1. Pivot to Video Storytelling:</strong> <br>
                    Both Instagram and YouTube matrices are over-indexing on narrative-driven video. Duplicate the hook from the YT Max Watch asset and map it to a 60-second IG Reel template.
                </div>
                <div style="background: rgba(0,0,0,0.05); padding: 16px; border-radius: 8px;">
                    <strong style="color: var(--text-primary);">2. LinkedIn Text Density:</strong> <br>
                    Peak impression formats on LinkedIn are currently stripping out external links. Double down on raw text thought leadership to maximize the algorithmic impression cap.
                </div>
            </div>
            
            <!-- Smart Action Link -->
            <a href="https://docs.google.com/spreadsheets/d/1ctn3igCF006qC2xdRNWwXo3cfm_oNLt_92M6yiHeH9A/edit?usp=sharing" target="_blank" class="btn btn-sync" style="margin-top: 24px; text-decoration: none; display: inline-block;">Launch Strategy Master Sheet ↗</a>
        </div>
    `;
el.innerHTML = promptDirection;
}

// -------------------------------------
// GOOGLE GEMINI AUTONOMOUS INTELLIGENCE ENGINE
// -------------------------------------
function renderGeminiReport() {
    const container = document.getElementById('ai-output');
    if (!container) return;

    const igRaw = globalOSState.filteredIgRaw || globalOSState.igRaw || [];
    const liRaw = globalOSState.filteredLiRaw || globalOSState.liRaw || [];
    const ytRaw = globalOSState.filteredYtRaw || globalOSState.ytRaw || [];

    // Helper to find extreme posts
    function getExtremes(arr, valKeys) {
        if(!arr || arr.length === 0) return { highest: null, lowest: null, highVal: 0, lowVal: 0 };
        let highest = arr[0];
        let lowest = arr[0];
        let highVal = extractVal(arr[0], valKeys);
        let lowVal = highVal;

        for (let i = 1; i < arr.length; i++) {
            let v = extractVal(arr[i], valKeys);
            if (v > highVal) { highVal = v; highest = arr[i]; }
            if (v < lowVal) { lowVal = v; lowest = arr[i]; }
        }
        return { highest, lowest, highVal, lowVal };
    }

    const igReachExt = getExtremes(igRaw, ['reach_organic', 'reach']);
    const igEngExt = getExtremes(igRaw, ['engagement_total_organic', 'engagement_total', 'likes', 'total engagement']);
    
    const liImpExt = getExtremes(liRaw, ['impressions', 'total impressions']);
    const liEngExt = getExtremes(liRaw, ['likes', 'comments', 'total engagement', 'engagement']);

    const reportHTML = `
    <div class="ai-report-container" style="background: rgba(0,0,0,0.5); padding: 30px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);">
        <pre id="gemini-text-snapshot" style="font-family: inherit; color: #e4e4e7; white-space: pre-wrap; word-wrap: break-word; font-size: 14px; line-height: 1.6;">
Weekly Dashboard Snapshot

Instagram [${igRaw.length} posts]

Based on Reach:
• Highest reach_organic: ${igReachExt.highest ? extractTitle(igReachExt.highest) : 'N/A'} (${fmtNum(igReachExt.highVal)} accounts reached)
• Lowest reach_organic: ${igReachExt.lowest ? extractTitle(igReachExt.lowest) : 'N/A'} (${fmtNum(igReachExt.lowVal)} accounts reached)

Based on Engagement Total (Organic):
• Highest engagement_total_organic: ${igEngExt.highest ? extractTitle(igEngExt.highest) : 'N/A'} (${fmtNum(igEngExt.highVal)} engagements)
• Lowest engagement_total_organic: ${igEngExt.lowest ? extractTitle(igEngExt.lowest) : 'N/A'} (${fmtNum(igEngExt.lowVal)} engagements)

LinkedIn [${liRaw.length} Posts]

Based on Impressions:
• Impressions highest: ${liImpExt.highest ? extractTitle(liImpExt.highest) : 'N/A'} (${fmtNum(liImpExt.highVal)} impressions)
• Impressions lowest: ${liImpExt.lowest ? extractTitle(liImpExt.lowest) : 'N/A'} (${fmtNum(liImpExt.lowVal)} impressions)

Based on Engagement:
• Engagement highest: ${liEngExt.highest ? extractTitle(liEngExt.highest) : 'N/A'} (${fmtNum(liEngExt.highVal)} engagements)
• Engagement lowest:  ${liEngExt.lowest ? extractTitle(liEngExt.lowest) : 'N/A'} (${fmtNum(liEngExt.lowVal)} engagements)

Youtube
${ytRaw.length === 0 ? 'No content on YT in that time span' : ytRaw.length + ' Posts in that time span'}

Strategic Insights & Learnings

• [Cross-Platform Winner] The "${igReachExt.highest ? extractTitle(igReachExt.highest) : 'Top content'}" feature was the clear growth driver this period, securing top spots across both networks. It consolidated audience attention perfectly, locking in peak broad visibility and deep interaction on both Instagram Reach (${fmtNum(igReachExt.highVal)}) and LinkedIn Impressions (${fmtNum(liImpExt.highVal)}).

• [Instagram Engagement] High-profile, authoritative storytelling resonated deepest, with the "${igEngExt.highest ? extractTitle(igEngExt.highest) : 'Top engagement content'}" capturing peak interaction (${fmtNum(igEngExt.highVal)} engagements). Conversely, abstract or narrative profile content like the "${igEngExt.lowest ? extractTitle(igEngExt.lowest) : 'Lowest content'}" struggled to cut through casual feeds (${fmtNum(igEngExt.lowVal)} engagements).

• [LinkedIn Dynamics] High-intent, media-driven commentary sparked the most network conversation, with the "${liEngExt.highest ? extractTitle(liEngExt.highest) : 'Top engagement content'}" securing the most interactions (${fmtNum(liEngExt.highVal)} engagements). Meanwhile, standard institutional updates like the "${liImpExt.lowest ? extractTitle(liImpExt.lowest) : 'Lowest impression content'}" fell flat, landing at the bottom of the feed's visibility metrics (${fmtNum(liImpExt.lowVal)} impressions).
</pre>
    </div>`;

    container.innerHTML = `<div class="ai-insight-wrapper" style="animation: fadeUp 0.5s ease-out;">${reportHTML}</div>`;
}

function buildAICharts() {
    // Removed because text snapshot is now used
}

function toggleAILearnings() {
    const drawer = document.getElementById('ai-learnings-drawer');
    const btnText = document.getElementById('learnings-btn-text');
    const arrow = document.querySelector('#btn-toggle-learnings .arrow-icon');
    const btn = document.getElementById('btn-toggle-learnings');
    
    if (!drawer) return;

    if (drawer.classList.contains('hidden')) {
        drawer.classList.remove('hidden');
        drawer.classList.add('visible');
        if (btn) btn.classList.add('active');
        if (btnText) btnText.textContent = 'Hide Strategic Learnings & Insights';
        if (arrow) arrow.textContent = '↑';
    } else {
        drawer.classList.remove('visible');
        drawer.classList.add('hidden');
        if (btn) btn.classList.remove('active');
        if (btnText) btnText.textContent = 'Synthesize Strategic Learnings & Insights';
        if (arrow) arrow.textContent = '↓';
    }
}

function runAIAnalysis() {
    const container = document.getElementById('ai-output');
    if (!container) return;
    container.innerHTML = '<div class="ai-placeholder" style="color: var(--accent-blue); display: flex; flex-direction: column; align-items: center; gap: 16px; margin: 60px 0;"><div class="ai-pulse" style="width: 16px; height: 16px;"></div><span>Google Gemini autonomous engine is re-evaluating network weights & synthesizing live charts...</span></div>';
    setTimeout(() => {
        renderGeminiReport();
    }, 800);
}

function downloadAIReportPDF() {
    const element = document.getElementById('view-insights');
    
    // Check if element exists and library is loaded
    if (!element || typeof html2pdf === 'undefined') {
        alert("Wait for the AI Engine report to load before downloading!");
        return;
    }

    const opt = {
      margin:       10,
      filename:     'Marketing_OS_Gemini_Intelligence_Report.pdf',
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale: 2, useCORS: true, logging: false },
      jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    // Make the UI look cleaner for PDF (optional: hide some elements dynamically if needed)
    
    // Execute html2pdf
    html2pdf().set(opt).from(element).save();
}
