const SUITS = [
    { name: "Herz", symbol: "♥", color: "red" },
    { name: "Karo", symbol: "♦", color: "red" },
    { name: "Pik", symbol: "♠", color: "black" },
    { name: "Kreuz", symbol: "♣", color: "black" }
];

const VALUES = [
    { value: 2, label: "2" },
    { value: 3, label: "3" },
    { value: 4, label: "4" },
    { value: 5, label: "5" },
    { value: 6, label: "6" },
    { value: 7, label: "7" },
    { value: 8, label: "8" },
    { value: 9, label: "9" },
    { value: 10, label: "10" },
    { value: 11, label: "B" },
    { value: 12, label: "D" },
    { value: 13, label: "K" },
    { value: 14, label: "A" }
];

const MAX_ACTIONS = 3;
const MAX_LIVES = 5;
const LEADER_CHARGES = 5;
const LEADER_BONUS = 3;
const STORAGE_KEY = "koenigskampf_setup_v1";

const GAME_MODES = {
    classic: {
        label: "Klassisch",
        maxPlayers: 6,
        allowedCounts: [2, 3, 4, 5, 6],
        hint: "Klassisch: Alle Regeln und Sonderkarten wie gewohnt (2–6 Spieler)."
    },
    custom: {
        label: "Individuell",
        maxPlayers: 6,
        allowedCounts: [2, 3, 4, 5, 6],
        hint: "Individuell: Wähle frei, welche Sonderkarten im Kartensatz enthalten sind (2–6 Spieler)."
    },
    leader: {
        label: "Anführer-Modus",
        maxPlayers: 4,
        allowedCounts: [2, 3, 4],
        hint: "Anführer-Modus (max. 4 Spieler): Jeder hat dauerhaft einen Anführer (+3). Keine Anführerkarten im Deck, dafür mehr Narr-Karten."
    },
    team: {
        label: "Team-Modus",
        maxPlayers: 6,
        allowedCounts: [4, 6],
        hint: "Team-Modus (4 oder 6 Spieler): Linke Spalte = Team A (Blau), rechte Spalte = Team B (Rot). Abwechselnder Zug (2v2 / 3v3)."
    }
};

const TEAM_INFO = {
    A: { label: "Team A", className: "team-a" },
    B: { label: "Team B", className: "team-b" }
};

const AI_PROFILES = {
    simple: { label: "KI: Basis (Simpel)", badge: "🤖 Basis" },
    aggressive: { label: "KI: Draufgänger", badge: "⚔ Draufgänger" },
    defensive: { label: "KI: Festung", badge: "🛡 Festung" },
    trickster: { label: "KI: Taktiker", badge: "🃏 Taktiker" },
    strategist: { label: "KI: Stratege (Profi)", badge: "🧠 Stratege" }
};

const SPECIAL_CARDS = [
    { name: "Extraleben", symbol: "♥", effect: "life", count: 3 },
    { name: "Kanone", symbol: "⚔", effect: "cannon", count: 3 },
    { name: "Phalanx", symbol: "♜", effect: "phalanx", count: 3 },
    { name: "Pest", symbol: "☠", effect: "plague", count: 2 },
    { name: "Schild", symbol: "🛡", effect: "shield", count: 3 },
    { name: "Narr", symbol: "🃏", effect: "joker", count: 1 },
    { name: "Magier", symbol: "✨", effect: "magician", count: 1 },

    // Neue Sonderkarten
    { name: "Blitz", symbol: "⚡", effect: "lightning", count: 2 },
    { name: "Spiegel", symbol: "🪞", effect: "mirror", count: 2 },
    { name: "Schatz", symbol: "💎", effect: "treasure", count: 2 },
    { name: "Zeitstopp", symbol: "⌛", effect: "timestop", count: 2 },
    { name: "Tausch", symbol: "🔄", effect: "swap", count: 2 }
];

const CUSTOM_SPECIAL_OPTIONS = [
    ...SPECIAL_CARDS.map(card => ({
        effect: card.effect,
        label: `${card.symbol} ${card.name} (${card.count})`
    })),
    {
        effect: "leader",
        label: "👑 Anführer (4)"
    }
];

let players = [];
let deck = [];
let discard = [];

let currentPlayer = 0;
let lastTeamTurn = null;
let teamTurnCursor = { A: -1, B: -1 };
let trump = null;
let currentMode = "classic";
let customEnabledEffects = new Set(CUSTOM_SPECIAL_OPTIONS.map(o => o.effect));
let dimInvalidDefense = true;

let pendingDefense = null;

let healingMode = false;
let discardMode = false;

let selectedCards = [];
let selectedTarget = null;

let gameOver = false;
let actionsUsed = 0;
let eliminationCounter = 0;
let roundNumber = 1;
let roundActedIds = new Set();

// Auslosungs-Phase vor dem allerersten Zug (berührt roundNumber / Team-Cursor nicht)
let openingRollActive = false;
let openingHighlightIndex = null;
let openingRollTimer = null;


// ========================================
// KI-GESCHWINDIGKEIT
// ========================================

function scheduleAI(callback) {
    setTimeout(callback, 2500);
}


// ========================================
// START SPIELER-AUSLOSUNG
// ========================================

function clearOpeningRoll() {
    openingRollActive = false;
    openingHighlightIndex = null;
    if (openingRollTimer !== null) {
        clearTimeout(openingRollTimer);
        openingRollTimer = null;
    }
}

function startOpeningRoll(onComplete) {
    clearOpeningRoll();

    const candidates = players
        .map((p, idx) => ({ p, idx }))
        .filter(({ p }) => p.alive)
        .map(({ idx }) => idx);

    if (candidates.length <= 1) {
        onComplete(candidates[0] ?? 0);
        return;
    }

    openingRollActive = true;
    const winnerIndex = candidates[Math.floor(Math.random() * candidates.length)];

    const steps = [];
    const rounds = 2;
    for (let r = 0; r < rounds; r++) {
        steps.push(...candidates);
    }
    const winnerPos = candidates.indexOf(winnerIndex);
    steps.push(...candidates.slice(0, winnerPos + 1));

    let stepIdx = 0;
    setStatus("🎲 Startspieler wird ausgelost...");
    renderPlayers();

    const tick = () => {
        if (gameOver || !openingRollActive) {
            clearOpeningRoll();
            return;
        }

        openingHighlightIndex = steps[stepIdx];
        renderPlayers();

        if (stepIdx >= steps.length - 1) {
            const chosen = openingHighlightIndex;
            openingRollTimer = setTimeout(() => {
                clearOpeningRoll();
                if (!gameOver) {
                    onComplete(chosen);
                }
            }, 450);
            return;
        }

        const progress = stepIdx / Math.max(1, steps.length - 1);
        const delay = Math.round(70 + progress * progress * 240);
        stepIdx++;
        openingRollTimer = setTimeout(tick, delay);
    };

    openingRollTimer = setTimeout(tick, 90);
}


// ========================================
// TEAM-HILFSFUNKTIONEN
// ========================================

function isTeamMode() {
    return currentMode === "team";
}

function getTeamForSlot(index, count) {
    if (!isTeamMode()) return null;
    return index % 2 === 0 ? "A" : "B";
}

function getOrderedTeamSlots(team) {
    return players
        .map((player, idx) => ({ player, idx }))
        .filter(({ player }) => player.team === team)
        .map(({ idx }) => idx);
}

function pickNextTeamPlayer() {
    const aliveA = players.filter(p => p.alive && p.team === "A");
    const aliveB = players.filter(p => p.alive && p.team === "B");

    if (aliveA.length === 0 && aliveB.length === 0) return null;

    let targetTeam;
    if (aliveA.length === 0) {
        targetTeam = "B";
    } else if (aliveB.length === 0) {
        targetTeam = "A";
    } else if (lastTeamTurn === "A") {
        targetTeam = "B";
    } else if (lastTeamTurn === "B") {
        targetTeam = "A";
    } else {
        targetTeam = "A";
    }

    const slots = getOrderedTeamSlots(targetTeam);
    if (slots.length === 0) return null;

    const prevSlot = teamTurnCursor[targetTeam];
    const startPos = prevSlot === -1
        ? 0
        : (slots.indexOf(prevSlot) + 1) % slots.length;

    for (let offset = 0; offset < slots.length; offset++) {
        const candidateIdx = slots[(startPos + offset) % slots.length];
        if (players[candidateIdx] && players[candidateIdx].alive) {
            teamTurnCursor[targetTeam] = candidateIdx;
            lastTeamTurn = targetTeam;
            return candidateIdx;
        }
    }

    return null;
}

function areTeammates(playerA, playerB) {
    if (!isTeamMode() || !playerA || !playerB) return false;
    return Boolean(playerA.team && playerB.team && playerA.team === playerB.team);
}

function getWinningTeam() {
    if (!isTeamMode()) return null;
    const aliveTeams = new Set(
        players.filter(p => p.alive && p.team).map(p => p.team)
    );
    if (aliveTeams.size === 1) {
        return Array.from(aliveTeams)[0];
    }
    return null;
}

function normalizePlayerCountForMode(mode, rawCount) {
    const modeInfo = GAME_MODES[mode] || GAME_MODES.classic;
    const allowed = modeInfo.allowedCounts || [2, 3, 4, 5, 6];
    const num = Number(rawCount) || 4;
    if (allowed.includes(num)) return num;
    if (mode === "team") {
        return num <= 4 ? 4 : 6;
    }
    return Math.min(modeInfo.maxPlayers, Math.max(2, num));
}


// ========================================
// RUNDENZÄHLER
// ========================================

function advanceRoundIfComplete() {
    const alivePlayers = players.filter(p => p.alive);
    if (alivePlayers.length === 0) return;

    const aliveSet = new Set(alivePlayers.map(p => p.id));
    roundActedIds = new Set([...roundActedIds].filter(id => aliveSet.has(id)));

    if (alivePlayers.every(p => roundActedIds.has(p.id))) {
        roundNumber++;
        roundActedIds.clear();
    }
}


// ========================================
// STATISTIKEN & LEADERBOARD
// ========================================

function createPlayerStats() {
    return {
        successfulAttacks: 0,
        failedAttacks: 0,
        lostLives: 0,
        healedLives: 0,
        eliminatedOrder: null,
        eliminatedRound: null
    };
}

function recordStat(player, key, delta = 1) {
    if (!player) return;
    if (!player.stats) {
        player.stats = createPlayerStats();
    }
    player.stats[key] = (player.stats[key] || 0) + delta;
}

function getRankedPlayers() {
    const winningTeam = getWinningTeam();

    return [...players].sort((a, b) => {
        const aOrder = a.stats ? a.stats.eliminatedOrder : null;
        const bOrder = b.stats ? b.stats.eliminatedOrder : null;

        const aAlive = aOrder === null;
        const bAlive = bOrder === null;

        if (aAlive && !bAlive) return -1;
        if (!aAlive && bAlive) return 1;

        if (!aAlive && !bAlive && aOrder !== bOrder) {
            return bOrder - aOrder;
        }

        if (winningTeam) {
            const aWin = a.team === winningTeam ? 1 : 0;
            const bWin = b.team === winningTeam ? 1 : 0;
            if (aWin !== bWin) return bWin - aWin;
        }

        if (a.lives !== b.lives) return b.lives - a.lives;
        return a.id - b.id;
    });
}

function buildLeaderboardRow(player, place, isEliminated) {
    const stats = player.stats || createPlayerStats();

    const medal = place === 1
        ? "🥇 1."
        : place === 2
            ? "🥈 2."
            : place === 3
                ? "🥉 3."
                : `${place}.`;

    const roleLabel = player.isAI
        ? (AI_PROFILES[player.aiProfile]?.badge || "🤖 KI")
        : "👤 Mensch";

    const eliminatedRoundCell = !isEliminated
        ? "–"
        : (stats.eliminatedRound !== null && stats.eliminatedRound !== undefined
            ? `Runde ${stats.eliminatedRound}`
            : "–");

    const tr = document.createElement("tr");
    if (player.team && TEAM_INFO[player.team]) {
        tr.classList.add(TEAM_INFO[player.team].className);
    }
    if (place === 1 && !isEliminated) tr.classList.add("rank-1");
    if (isEliminated) tr.classList.add("eliminated-row");

    tr.innerHTML = `
        <td>${medal}</td>
        <td title="${escapeHTML(player.name)} (${escapeHTML(roleLabel)})">${escapeHTML(player.name)}<span class="leaderboard-role">${escapeHTML(roleLabel)}</span></td>
        <td>${eliminatedRoundCell}</td>
        <td>${stats.successfulAttacks}</td>
        <td>${stats.failedAttacks}</td>
        <td>${stats.lostLives}</td>
        <td>${stats.healedLives}</td>
    `;

    return tr;
}

function hideLeaderboard() {
    const wrapper = document.getElementById("leaderboardInTable");
    const leftBody = document.getElementById("leaderboardBodyLeft");
    const rightBody = document.getElementById("leaderboardBodyRight");
    const rightCol = document.getElementById("leaderboardColRight");

    if (leftBody) leftBody.innerHTML = "";
    if (rightBody) rightBody.innerHTML = "";
    if (rightCol) rightCol.hidden = true;
    if (wrapper) wrapper.hidden = true;
}

function renderLeaderboard() {
    const wrapper = document.getElementById("leaderboardInTable");
    const leftBody = document.getElementById("leaderboardBodyLeft");
    const rightBody = document.getElementById("leaderboardBodyRight");
    const rightCol = document.getElementById("leaderboardColRight");

    if (!wrapper || !leftBody || !rightBody || !rightCol) return;

    const ranked = getRankedPlayers();
    leftBody.innerHTML = "";
    rightBody.innerHTML = "";

    ranked.forEach((player, idx) => {
        const place = idx + 1;
        const stats = player.stats || createPlayerStats();
        const isEliminated = stats.eliminatedOrder !== null;
        const row = buildLeaderboardRow(player, place, isEliminated);

        if (idx < 3) {
            leftBody.appendChild(row);
        } else {
            rightBody.appendChild(row);
        }
    });

    rightCol.hidden = ranked.length <= 3;
    wrapper.hidden = false;
}


// ========================================
// KARTEN ERSTELLEN
// ========================================

function createDeck(mode = currentMode, enabledEffects = customEnabledEffects) {
    const cards = [];

    SUITS.forEach(suit => {
        VALUES.forEach(cardValue => {
            cards.push({
                id: crypto.randomUUID(),
                suit: suit.name,
                symbol: suit.symbol,
                color: suit.color,
                value: cardValue.value,
                label: cardValue.label,
                special: false
            });
        });
    });

    const isEffectEnabled = effect => {
        if (mode === "classic" || mode === "team") return true;
        if (mode === "leader") return effect !== "leader";
        return enabledEffects.has(effect);
    };

    SPECIAL_CARDS.forEach(special => {
        if (!isEffectEnabled(special.effect)) return;

        let count = special.count;
        if (mode === "leader" && special.effect === "joker") {
            count += SUITS.length;
        }

        for (let i = 0; i < count; i++) {
            cards.push({
                id: crypto.randomUUID(),
                suit: null,
                symbol: special.symbol,
                color: "black",
                value: 0,
                label: special.name,
                special: true,
                effect: special.effect
            });
        }
    });

    if (isEffectEnabled("leader")) {
        SUITS.forEach(suit => {
            cards.push({
                id: crypto.randomUUID(),
                suit: suit.name,
                symbol: suit.symbol,
                color: suit.color,
                value: 0,
                label: "Anführer",
                special: true,
                effect: "leader"
            });
        });
    }

    return shuffle(cards);
}


// ========================================
// KARTEN MISCHEN
// ========================================

function shuffle(array) {
    const result = [...array];

    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }

    return result;
}


// ========================================
// ANFÜHRER- & EFFEKTWERT-HILFSFUNKTIONEN
// ========================================

function getSuitInfo(suitName) {
    return SUITS.find(s => s.name === suitName) || null;
}

function getPlayerLeaders(player) {
    if (!player) return [];
    if (Array.isArray(player.leaders)) return player.leaders;
    if (player.leader) {
        player.leaders = [player.leader];
        player.leader = null;
        return player.leaders;
    }
    player.leaders = [];
    return player.leaders;
}

function getLeaderBonus(player, card) {
    if (!player || !card || card.special) return 0;
    const leaders = getPlayerLeaders(player);
    let bonus = 0;

    for (const leader of leaders) {
        if (!leader) continue;
        if (!leader.permanent && leader.charges <= 0) continue;
        if (leader.suit === card.suit) {
            bonus += LEADER_BONUS;
        }
    }

    return bonus;
}

function tickLeader(player) {
    const leaders = getPlayerLeaders(player);
    if (leaders.length === 0) return;

    const remaining = [];
    for (const leader of leaders) {
        if (!leader) continue;
        if (leader.permanent) {
            remaining.push(leader);
            continue;
        }
        leader.charges--;
        if (leader.charges > 0) {
            remaining.push(leader);
        }
    }

    player.leaders = remaining;
}

function getEffectiveCardValue(card, player, defense = false, pendingDefenseRef = null) {
    if (!card || card.special || !player) return null;

    const leaderBonus = getLeaderBonus(player, card);
    const penalty = defense
        ? (pendingDefenseRef && typeof pendingDefenseRef.penalty === "number"
            ? pendingDefenseRef.penalty
            : (player.plaguePenalty || 0))
        : 0;

    const hasMatchingLeader = leaderBonus > 0;
    const hasDefensePenalty = defense && penalty > 0;

    if (!hasMatchingLeader && !hasDefensePenalty) return null;

    return card.value + leaderBonus - penalty;
}

function formatEffectiveValue(value) {
    if (value <= 0) return "0";
    if (value <= 10) return String(value);
    if (value === 11) return "B";
    if (value === 12) return "D";
    if (value === 13) return "K";
    if (value === 14) return "A";
    return `A + ${value - 14}`;
}


// ========================================
// MODUS- & SONDERKARTEN-KONFIGURATION
// ========================================

function getSelectedMode() {
    const modeSelect = document.getElementById("gameMode");
    const value = modeSelect ? modeSelect.value : "classic";
    return GAME_MODES[value] ? value : "classic";
}

function renderCustomSpecialsConfig() {
    const container = document.getElementById("customSpecialCards");
    if (!container) return;

    container.innerHTML = "";

    CUSTOM_SPECIAL_OPTIONS.forEach(option => {
        const label = document.createElement("label");
        label.className = "custom-card-option";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.dataset.effect = option.effect;
        checkbox.checked = customEnabledEffects.has(option.effect);

        checkbox.addEventListener("change", () => {
            if (checkbox.checked) {
                customEnabledEffects.add(option.effect);
            } else {
                customEnabledEffects.delete(option.effect);
            }
            saveSetupConfig();
        });

        const text = document.createElement("span");
        text.textContent = option.label;

        label.appendChild(checkbox);
        label.appendChild(text);
        container.appendChild(label);
    });
}

const customSelectAllBtn = document.getElementById("customSelectAll");
if (customSelectAllBtn) {
    customSelectAllBtn.addEventListener("click", event => {
        event.preventDefault();
        customEnabledEffects = new Set(CUSTOM_SPECIAL_OPTIONS.map(o => o.effect));
        renderCustomSpecialsConfig();
        saveSetupConfig();
    });
}

const customSelectNoneBtn = document.getElementById("customSelectNone");
if (customSelectNoneBtn) {
    customSelectNoneBtn.addEventListener("click", event => {
        event.preventDefault();
        customEnabledEffects.clear();
        renderCustomSpecialsConfig();
        saveSetupConfig();
    });
}

function syncModeUI() {
    const mode = getSelectedMode();
    const modeInfo = GAME_MODES[mode];
    const countSelect = document.getElementById("playerCount");
    const customPanel = document.getElementById("customSpecialsPanel");
    const modeHint = document.getElementById("modeHint");
    const namesContainer = document.getElementById("playerNames");

    if (modeHint) {
        modeHint.textContent = modeInfo.hint;
    }

    if (customPanel) {
        customPanel.hidden = mode !== "custom";
    }

    if (namesContainer) {
        namesContainer.classList.toggle("team-setup", mode === "team");
    }

    if (countSelect) {
        const allowed = new Set(modeInfo.allowedCounts || [2, 3, 4, 5, 6]);
        Array.from(countSelect.options).forEach(opt => {
            const val = Number(opt.value);
            opt.disabled = !allowed.has(val);
        });

        const normalized = normalizePlayerCountForMode(mode, countSelect.value);
        if (Number(countSelect.value) !== normalized) {
            countSelect.value = String(normalized);
            createNameInputs();
        }
    }
}

document.getElementById("gameMode")
    .addEventListener("change", () => {
        syncModeUI();
        saveSetupConfig();
    });


// ========================================
// SPIELERNAMEN, KI-AUSWAHL & SPEICHERN
// ========================================

document.getElementById("playerCount")
    .addEventListener("change", () => {
        createNameInputs();
        saveSetupConfig();
    });

function createNameInputs() {
    const mode = getSelectedMode();
    const count = normalizePlayerCountForMode(
        mode,
        document.getElementById("playerCount").value
    );

    const container = document.getElementById("playerNames");
    container.innerHTML = "";

    for (let i = 0; i < count; i++) {
        const row = document.createElement("div");
        row.style.marginBottom = "15px";

        const input = document.createElement("input");
        const teamSuffix = mode === "team"
            ? (i % 2 === 0 ? " (Team A)" : " (Team B)")
            : "";

        input.type = "text";
        input.placeholder = `Name Spieler ${i + 1}${teamSuffix}`;
        input.id = `playerName${i}`;
        input.value = `Spieler ${i + 1}`;

        const select = document.createElement("select");
        select.id = `playerType${i}`;

        select.innerHTML = `
            <option value="human">Mensch</option>
            <option value="ai:simple">KI: Basis (Simpel)</option>
            <option value="ai:aggressive">KI: Draufgänger</option>
            <option value="ai:defensive">KI: Festung</option>
            <option value="ai:trickster">KI: Taktiker</option>
            <option value="ai:strategist">KI: Stratege (Profi)</option>
        `;

        row.appendChild(input);
        row.appendChild(select);

        container.appendChild(row);
    }
}

function saveSetupConfig() {
    const mode = getSelectedMode();
    const count = normalizePlayerCountForMode(
        mode,
        document.getElementById("playerCount").value
    );
    const entries = [];

    for (let i = 0; i < count; i++) {
        const nameEl = document.getElementById(`playerName${i}`);
        const typeEl = document.getElementById(`playerType${i}`);
        if (!nameEl || !typeEl) continue;

        entries.push({
            name: nameEl.value,
            type: typeEl.value
        });
    }

    const dimToggle = document.getElementById("dimInvalidDefense");
    const dimDefenseValue = dimToggle ? dimToggle.checked : dimInvalidDefense;

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            mode,
            count,
            entries,
            customSpecials: Array.from(customEnabledEffects),
            dimInvalidDefense: dimDefenseValue
        }));
    } catch {
        // Ignorieren, falls Speicher blockiert ist
    }
}

function normalizePlayerTypeValue(rawType) {
    if (rawType === "human") return "human";
    if (typeof rawType === "string" && rawType.startsWith("ai:")) {
        const profile = rawType.split(":")[1];
        return AI_PROFILES[profile] ? `ai:${profile}` : "ai:simple";
    }
    return "human";
}

function loadSetupConfig() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;

        const data = JSON.parse(raw);
        if (!data || !Array.isArray(data.entries)) return;

        const modeSelect = document.getElementById("gameMode");
        const mode = GAME_MODES[data.mode] ? data.mode : "classic";
        if (modeSelect) modeSelect.value = mode;

        if (Array.isArray(data.customSpecials)) {
            const validEffects = new Set(CUSTOM_SPECIAL_OPTIONS.map(o => o.effect));
            customEnabledEffects = new Set(
                data.customSpecials.filter(eff => validEffects.has(eff))
            );
        }

        const dimToggle = document.getElementById("dimInvalidDefense");
        dimInvalidDefense = typeof data.dimInvalidDefense === "boolean"
            ? data.dimInvalidDefense
            : true;
        if (dimToggle) {
            dimToggle.checked = dimInvalidDefense;
        }

        renderCustomSpecialsConfig();

        const countSelect = document.getElementById("playerCount");
        const count = normalizePlayerCountForMode(mode, data.count);
        countSelect.value = String(count);

        createNameInputs();

        data.entries.slice(0, count).forEach((entry, i) => {
            const nameEl = document.getElementById(`playerName${i}`);
            const typeEl = document.getElementById(`playerType${i}`);
            if (nameEl && typeof entry.name === "string") nameEl.value = entry.name;
            if (typeEl && typeof entry.type === "string") {
                typeEl.value = normalizePlayerTypeValue(entry.type);
            }
        });

        syncModeUI();
    } catch {
        // Ignorieren bei defektem JSON
    }
}

renderCustomSpecialsConfig();
createNameInputs();
loadSetupConfig();
syncModeUI();

const dimDefenseCheckbox = document.getElementById("dimInvalidDefense");
if (dimDefenseCheckbox) {
    dimDefenseCheckbox.addEventListener("change", () => {
        dimInvalidDefense = dimDefenseCheckbox.checked;
        saveSetupConfig();
    });
}

document.getElementById("playerNames").addEventListener("input", saveSetupConfig);
document.getElementById("playerNames").addEventListener("change", saveSetupConfig);

document.getElementById("targetPlayer")
    .addEventListener("change", event => {
        if (openingRollActive) return;
        const value = event.target.value;
        const parsed = value === "" ? -1 : Number(value);
        setSelectedTarget(parsed);
    });

const rematchButton = document.getElementById("rematchButton");
if (rematchButton) {
    rematchButton.addEventListener("click", () => {
        clearOpeningRoll();
        loadSetupConfig();
        startGame();
    });
}


// ========================================
// SPIEL STARTEN
// ========================================

document.getElementById("startButton")
    .addEventListener("click", startGame);

function startGame() {
    clearOpeningRoll();
    saveSetupConfig();

    currentMode = getSelectedMode();

    const dimToggle = document.getElementById("dimInvalidDefense");
    dimInvalidDefense = dimToggle ? dimToggle.checked : dimInvalidDefense;

    const count = normalizePlayerCountForMode(
        currentMode,
        document.getElementById("playerCount").value
    );

    players = [];
    lastTeamTurn = null;
    teamTurnCursor = { A: -1, B: -1 };
    eliminationCounter = 0;
    roundNumber = 1;
    roundActedIds = new Set();

    const permanentLeaders = currentMode === "leader" ? shuffle(SUITS) : [];

    for (let i = 0; i < count; i++) {
        const name = document.getElementById(
            `playerName${i}`
        ).value.trim();

        const rawType = normalizePlayerTypeValue(
            document.getElementById(`playerType${i}`).value
        );
        const isAI = rawType.startsWith("ai:");
        const aiProfile = isAI ? rawType.split(":")[1] : null;

        const leaders = currentMode === "leader"
            ? [{
                suit: permanentLeaders[i % permanentLeaders.length].name,
                charges: Infinity,
                permanent: true
            }]
            : [];

        players.push({
            id: i,
            name: name || `Spieler ${i + 1}`,
            team: getTeamForSlot(i, count),
            hand: [],
            lives: MAX_LIVES,
            alive: true,
            healedThisTurn: false,
            isAI: isAI,
            aiProfile: aiProfile,
            plaguePenalty: 0,
            actionsToSkip: 0,
            leaders,
            stats: createPlayerStats()
        });
    }

    deck = createDeck(currentMode, customEnabledEffects);
    discard = [];

    currentPlayer = 0;

    pendingDefense = null;
    healingMode = false;
    discardMode = false;
    selectedCards = [];
    selectedTarget = null;

    gameOver = false;
    actionsUsed = 0;

    trump = SUITS[
        Math.floor(Math.random() * SUITS.length)
    ];

    players.forEach(player => drawCards(player, 6));

    document.getElementById("setup").hidden = true;
    document.getElementById("game").hidden = false;
    document.getElementById("winnerArea").hidden = true;
    document.getElementById("handPanel").hidden = false;
    hideLeaderboard();

    startOpeningRoll(starterIdx => {
        currentPlayer = starterIdx;

        if (isTeamMode() && players[starterIdx]?.team) {
            const starterTeam = players[starterIdx].team;
            const otherTeam = starterTeam === "A" ? "B" : "A";
            lastTeamTurn = otherTeam;
            teamTurnCursor[starterTeam] = starterIdx;
        }

        beginTurn();
    });
}


// ========================================
// KARTEN NACHZIEHEN
// ========================================

function drawCards(player, amount) {
    for (let i = 0; i < amount; i++) {
        if (deck.length === 0) {
            reshuffleDiscard();
        }

        if (deck.length === 0) break;

        player.hand.push(deck.pop());
    }
}

function reshuffleDiscard() {
    if (discard.length === 0) return;

    deck = shuffle(discard);
    discard = [];
}


// ========================================
// AKTIONEN VERWALTEN
// ========================================

function hasActionsLeft() {
    return actionsUsed < MAX_ACTIONS;
}

function consumeAction() {
    if (!hasActionsLeft()) {
        setStatus(
            "Du hast bereits alle 3 Aktionen verbraucht!"
        );

        return false;
    }

    actionsUsed++;
    return true;
}

function getActionText() {
    return `Aktionen: ${actionsUsed} / ${MAX_ACTIONS}`;
}


// ========================================
// ZUG BEGINNEN
// ========================================

function beginTurn() {
    if (gameOver || openingRollActive) return;

    const player = players[currentPlayer];

    if (!player || !player.alive) {
        nextPlayer();
        return;
    }

    if (isTeamMode() && player.team) {
        lastTeamTurn = player.team;
        teamTurnCursor[player.team] = currentPlayer;
    }

    roundActedIds.add(player.id);

    pendingDefense = null;
    healingMode = false;
    discardMode = false;
    selectedCards = [];
    selectedTarget = null;

    actionsUsed = Math.min(
        player.actionsToSkip || 0,
        MAX_ACTIONS
    );

    const skipped = actionsUsed;
    player.actionsToSkip = 0;

    if (player.hand.length < 6) {
        drawCards(player, 6 - player.hand.length);
    }

    player.healedThisTurn = false;

    const teamPrefix = isTeamMode() && player.team
        ? `[${TEAM_INFO[player.team].label}] `
        : "";

    if (skipped > 0) {
        setStatus(
            `${teamPrefix}${player.name} verliert durch Zeitstopp ${skipped} Aktion(en)!`
        );
    } else {
        setStatus(`${teamPrefix}${player.name} ist am Zug.`);
    }

    render();

    if (player.isAI) {
        scheduleAI(runAITurn);
    }
}


// ========================================
// NÄCHSTER SPIELER
// ========================================

function nextPlayer() {
    if (checkWinner()) return;

    advanceRoundIfComplete();

    if (isTeamMode()) {
        const nextIdx = pickNextTeamPlayer();
        if (nextIdx === null) {
            checkWinner();
            return;
        }
        currentPlayer = nextIdx;
        beginTurn();
        return;
    }

    let next = currentPlayer;
    let guard = 0;

    do {
        next = (next + 1) % players.length;
        guard++;
    } while ((!players[next] || !players[next].alive) && guard <= players.length);

    currentPlayer = next;

    beginTurn();
}


// ========================================
// KARTEN DARSTELLEN
// ========================================

function createCardElement(card, callback, selected = false, effectiveLabel = null, extraClass = "") {
    const element = document.createElement("button");

    element.className =
        `card ${card.color}` +
        (card.special ? " special-card" : "") +
        (selected ? " selected" : "") +
        (extraClass ? ` ${extraClass}` : "");

    const effectiveHTML = effectiveLabel
        ? `<span class="effective-value">(${escapeHTML(effectiveLabel)})</span>`
        : "";

    element.innerHTML = `
        <span class="value">${escapeHTML(card.label)}</span>
        ${effectiveHTML}
        <span class="suit">${card.symbol}</span>
    `;

    element.addEventListener("click", callback);

    return element;
}


// ========================================
// SPIELER DARSTELLEN & ZIEL-SYNC
// ========================================

function isValidTargetIndex(index, options = {}) {
    const allowTeammates = Boolean(options.allowTeammates);
    if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= players.length ||
        !players[index] ||
        !players[index].alive ||
        index === currentPlayer
    ) {
        return false;
    }

    if (!allowTeammates && areTeammates(players[currentPlayer], players[index])) {
        return false;
    }

    return true;
}

function setSelectedTarget(index) {
    selectedTarget = isValidTargetIndex(index, { allowTeammates: isTeamMode() }) ? index : null;

    const targetSelect = document.getElementById("targetPlayer");
    if (targetSelect) {
        targetSelect.value = selectedTarget !== null ? String(selectedTarget) : "";
    }

    syncPlayerTargetClasses();
}

function syncPlayerTargetClasses() {
    const cards = document.querySelectorAll("#players .player");
    cards.forEach(el => {
        const index = Number(el.dataset.playerIndex);
        const isSelected = index === selectedTarget && isValidTargetIndex(index, { allowTeammates: isTeamMode() });
        el.classList.toggle("target-selected", isSelected);
        if (el.hasAttribute("aria-pressed")) {
            el.setAttribute("aria-pressed", String(isSelected));
        }
    });
}

function renderPlayers() {
    const container = document.getElementById("players");
    container.innerHTML = "";

    const activePlayer = players[currentPlayer];

    const entries = players.map((player, index) => ({ player, index }));
    if (isTeamMode()) {
        entries.sort((a, b) => {
            if (a.player.team !== b.player.team) {
                return a.player.team === "A" ? -1 : 1;
            }
            return a.index - b.index;
        });
    }

    entries.forEach(({ player, index }) => {
        const element = document.createElement("div");

        element.className = "player";
        element.dataset.playerIndex = String(index);

        if (player.team && TEAM_INFO[player.team]) {
            element.classList.add(TEAM_INFO[player.team].className);
        }

        const isHighlighted = openingRollActive
            ? index === openingHighlightIndex
            : (player.alive && index === currentPlayer && !gameOver);

        if (isHighlighted) {
            element.classList.add("active");
        }

        if (openingRollActive && index === openingHighlightIndex) {
            element.classList.add("rolling");
        }

        if (!player.alive) {
            element.classList.add("dead");
        }

        const isTargetable = !openingRollActive && player.alive && index !== currentPlayer && !gameOver;
        if (isTargetable) {
            element.classList.add("targetable");
            element.setAttribute("role", "button");
            element.setAttribute("tabindex", "0");
            element.setAttribute("aria-pressed", String(index === selectedTarget));

            element.addEventListener("click", () => {
                if (gameOver || openingRollActive || pendingDefense || discardMode) return;
                setSelectedTarget(index);
            });

            element.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    if (gameOver || openingRollActive || pendingDefense || discardMode) return;
                    setSelectedTarget(index);
                }
            });
        }

        if (index === selectedTarget && isTargetable) {
            element.classList.add("target-selected");
        }

        const hearts =
            "♥".repeat(player.lives) +
            "♡".repeat(MAX_LIVES - player.lives);

        const profileInfo = player.isAI
            ? (AI_PROFILES[player.aiProfile] || AI_PROFILES.simple)
            : null;

        const teamBadge = player.team && TEAM_INFO[player.team]
            ? `<span class="team-badge ${TEAM_INFO[player.team].className}">${TEAM_INFO[player.team].label}</span>`
            : "";

        const statusBadges = [];
        const leaders = getPlayerLeaders(player).filter(
            leader => leader && (leader.permanent || leader.charges > 0)
        );
        for (const leader of leaders) {
            const suitInfo = getSuitInfo(leader.suit);
            const symbol = suitInfo ? suitInfo.symbol : "";
            const chargeLabel = leader.permanent
                ? "dauerhaft"
                : `(${leader.charges} Akt.)`;
            statusBadges.push(
                `<span class="effect-status leader-status">👑 ${symbol} +${LEADER_BONUS}<br>${chargeLabel}</span>`
            );
        }
        if ((player.plaguePenalty || 0) > 0) {
            statusBadges.push(
                `<span class="effect-status plague-status">☠ Pest<br>(-${player.plaguePenalty})</span>`
            );
        }
        if ((player.actionsToSkip || 0) > 0) {
            statusBadges.push(
                `<span class="effect-status timestop-status">⌛ Zeit<br>(-${player.actionsToSkip} Akt.)</span>`
            );
        }

        const mateHint = isTeamMode() && activePlayer && index !== currentPlayer && areTeammates(activePlayer, player)
            ? `<br><small>🤝 Verbündet</small>`
            : "";

        element.innerHTML = `
            <div class="player-info">
                <strong>${escapeHTML(player.name)}${teamBadge}</strong>
                <div class="hearts">${hearts}</div>
                <small>${player.hand.length} Karten</small>
                <br>
                <small>${player.alive ? "Im Spiel" : "Ausgeschieden"}</small>
                <br>
                <small>${player.isAI ? profileInfo.badge : "👤 Mensch"}</small>
                ${mateHint}
            </div>
            ${statusBadges.length > 0 ? `<div class="player-effects">${statusBadges.join("")}</div>` : ""}
        `;

        container.appendChild(element);
    });
}


// ========================================
// HANDKARTEN DARSTELLEN
// ========================================

function renderHand(player, container, defense = false) {
    container.innerHTML = "";

    player.hand.forEach(card => {
        const isSelected = selectedCards.includes(card.id);
        const effValue = getEffectiveCardValue(card, player, defense, pendingDefense);
        const effectiveLabel = effValue !== null ? formatEffectiveValue(effValue) : null;

        let extraClass = "";
        if (defense && dimInvalidDefense && pendingDefense) {
            const isValid = canDefend(
                card,
                pendingDefense.card,
                pendingDefense.penalty || 0,
                pendingDefense.reflected,
                player,
                pendingDefense.attackBonus || 0
            );
            if (!isValid) {
                extraClass = "invalid-defense";
            }
        }

        const element = createCardElement(
            card,
            () => {
                if (openingRollActive) return;
                if (defense) {
                    defend(card);
                } else if (discardMode) {
                    discardSelectedCard(card);
                } else if (healingMode) {
                    selectHealingCard(card);
                } else if (card.special) {
                    playSpecialCard(card);
                } else {
                    attack(card);
                }
            },
            isSelected,
            effectiveLabel,
            extraClass
        );

        container.appendChild(element);
    });
}


// ========================================
// SPIELFELD AKTUALISIEREN
// ========================================

function render() {
    if (gameOver || openingRollActive) return;

    const player = players[currentPlayer];

    document.getElementById("trump").textContent =
        `${trump.symbol} ${trump.name}`;

    document.getElementById("deckCount").textContent =
        deck.length;

    renderPlayers();

    document.getElementById("activeTitle").textContent =
        `${player.name} ist am Zug`;

    document.getElementById("actionInfo").textContent =
        getActionText();

    const targetSelect =
        document.getElementById("targetPlayer");

    targetSelect.innerHTML = "";

    const placeholder = document.createElement("option");

    placeholder.value = "";
    placeholder.textContent = "— Spieler auswählen —";
    placeholder.disabled = true;
    placeholder.selected = true;

    targetSelect.appendChild(placeholder);

    targetSelect.setAttribute(
        "aria-label",
        "Zielspieler auswählen"
    );

    let targetLabel =
        document.getElementById("targetPlayerLabel");

    if (!targetLabel) {
        targetLabel = document.createElement("label");

        targetLabel.id = "targetPlayerLabel";
        targetLabel.htmlFor = "targetPlayer";

        targetSelect.parentNode.insertBefore(
            targetLabel,
            targetSelect
        );
    }

    targetLabel.textContent = isTeamMode()
        ? "Zielspieler (Gegner für Angriff/Effekte, Teamkollege nur für Tausch): "
        : "Zielspieler (für Angriff, Kanone, Pest, Magier, Zeitstopp und Tausch): ";

    targetLabel.hidden = false;
    targetSelect.hidden = false;

    players.forEach((target, index) => {
        if (target.alive && index !== currentPlayer) {
            const option = document.createElement("option");

            option.value = index;
            const teamTag = isTeamMode() && target.team
                ? ` [${TEAM_INFO[target.team].label}]`
                : "";
            option.textContent = `${target.name}${teamTag}`;

            targetSelect.appendChild(option);
        }
    });

    if (!isValidTargetIndex(selectedTarget, { allowTeammates: isTeamMode() })) {
        selectedTarget = null;
    }
    targetSelect.value = selectedTarget !== null ? String(selectedTarget) : "";
    syncPlayerTargetClasses();

    const defenseArea =
        document.getElementById("defenseArea");
    const handPanel =
        document.getElementById("handPanel");

    if (pendingDefense) {
        defenseArea.hidden = false;
        handPanel.hidden = true;

        document.getElementById("actions").hidden = true;

        document.getElementById("handTitle").textContent =
            "Verteidigung";

        document.getElementById("handHint").textContent =
            "Wähle eine passende Verteidigungskarte.";

        document.getElementById("hand").innerHTML = "";

        const defender = players[pendingDefense.defender];
        const bonusText = pendingDefense.attackBonus > 0
            ? ` (+${pendingDefense.attackBonus} Anführer)`
            : "";

        document.getElementById("defenseMessage").textContent =
            `${defender.name}: Verteidige gegen ` +
            `${pendingDefense.card.label} ` +
            `${pendingDefense.card.symbol}${bonusText}!`;

        renderHand(
            defender,
            document.getElementById("defenseHand"),
            true
        );

    } else {
        defenseArea.hidden = true;
        handPanel.hidden = false;

        document.getElementById("actions").hidden = false;

        document.getElementById("handTitle").textContent =
            `Handkarten von ${player.name}`;

        if (discardMode) {
            document.getElementById("handHint").textContent =
                "Schatz: Wähle eine Karte aus, die du abwerfen möchtest.";
        } else if (healingMode) {
            document.getElementById("handHint").textContent =
                "Wähle drei normale Karten derselben Farbe.";
        } else {
            document.getElementById("handHint").textContent =
                "Wähle eine Karte zum Angreifen oder eine Sonderkarte.";
        }

        renderHand(player, document.getElementById("hand"));

        document.getElementById("healButton").disabled =
            discardMode ||
            player.healedThisTurn ||
            player.lives >= MAX_LIVES ||
            player.hand.filter(c => !c.special).length < 3 ||
            !hasActionsLeft();

        document.getElementById("endTurnButton").disabled =
            discardMode;

        document.getElementById("actionMessage").textContent =
            discardMode
                ? "Du musst noch eine Karte abwerfen!"
                : healingMode
                    ? `Ausgewählt: ${selectedCards.length} / 3`
                    : `${getActionText()} – maximal 3 Aktionen pro Zug.`;
    }

    renderAttacks();
}


// ========================================
// ANGRIFFE ANZEIGEN
// ========================================

function renderAttacks() {
    const area = document.getElementById("attackArea");
    area.innerHTML = "";

    if (pendingDefense) {
        const attack = pendingDefense.card;
        const bonus = pendingDefense.attackBonus || 0;

        const element = document.createElement("div");
        element.className = "attack";

        element.textContent =
            `Angriff auf ${players[pendingDefense.defender].name}: ` +
            `${attack.label} ${attack.symbol}` +
            (bonus > 0 ? ` (+${bonus})` : "");

        if (pendingDefense.reflected) {
            element.textContent += " (reflektiert)";
        }

        area.appendChild(element);
    }
}


// ========================================
// ZIELSPIELER PRÜFEN
// ========================================

function getSelectedTarget(options = {}) {
    const allowTeammates = Boolean(options.allowTeammates);
    if (isValidTargetIndex(selectedTarget, { allowTeammates })) {
        return selectedTarget;
    }

    const value =
        document.getElementById("targetPlayer").value;

    const index = value === "" ? -1 : Number(value);

    return isValidTargetIndex(index, { allowTeammates }) ? index : null;
}


// ========================================
// ANGREIFEN
// ========================================

function attack(card) {
    if (
        gameOver ||
        openingRollActive ||
        pendingDefense ||
        healingMode ||
        discardMode
    ) return;

    if (card.special) return;

    if (!hasActionsLeft()) {
        setStatus(
            "Du hast bereits alle 3 Aktionen verbraucht!"
        );

        return;
    }

    const attacker = players[currentPlayer];
    const targetIndex = getSelectedTarget({ allowTeammates: false });

    if (targetIndex === null) {
        setStatus(
            isTeamMode()
                ? "Bitte wähle einen Gegner als Angriffsziel."
                : "Bitte wähle ein gültiges Angriffsziel."
        );
        return;
    }

    if (!consumeAction()) return;

    const attackBonus = getLeaderBonus(attacker, card);
    tickLeader(attacker);

    removeCard(attacker, card);

    pendingDefense = {
        attacker: currentPlayer,
        defender: targetIndex,
        card: card,
        attackBonus: attackBonus,
        penalty: players[targetIndex].plaguePenalty || 0,
        reflected: false
    };

    setStatus(
        `${attacker.name} greift ${players[targetIndex].name} an!` +
        (attackBonus > 0 ? ` (Anführer +${attackBonus})` : "")
    );

    render();

    if (players[targetIndex].isAI) {
        scheduleAI(runAIDefense);
    }
}


// ========================================
// SONDERKARTEN AUSWÄHLEN
// ========================================

function playSpecialCard(card) {
    if (
        gameOver ||
        openingRollActive ||
        pendingDefense ||
        healingMode ||
        discardMode
    ) return;

    if (
        !card.special ||
        card.effect === "shield" ||
        card.effect === "mirror"
    ) {
        return;
    }

    if (!hasActionsLeft()) {
        setStatus(
            "Du hast bereits alle 3 Aktionen verbraucht!"
        );

        return;
    }

    const player = players[currentPlayer];

    const enemyTargetEffects = [
        "cannon",
        "plague",
        "magician",
        "timestop"
    ];

    let targetIndex = null;

    if (enemyTargetEffects.includes(card.effect)) {
        targetIndex = getSelectedTarget({ allowTeammates: false });

        if (targetIndex === null) {
            setStatus(
                isTeamMode()
                    ? "Bitte wähle zuerst einen Gegner als Ziel aus."
                    : "Bitte wähle zuerst einen Zielspieler aus."
            );

            return;
        }
    } else if (card.effect === "swap") {
        targetIndex = getSelectedTarget({ allowTeammates: true });

        if (targetIndex === null) {
            setStatus(
                "Bitte wähle zuerst einen Zielspieler für den Tausch aus."
            );

            return;
        }
    }

    if (
        card.effect === "life" &&
        player.lives >= MAX_LIVES
    ) {
        setStatus("Du hast bereits die maximalen 5 Leben!");
        return;
    }

    if (!consumeAction()) return;

    removeCard(player, card);
    discard.push(card);

    switch (card.effect) {

        // ANFÜHRER
        case "leader": {
            const leaders = getPlayerLeaders(player);
            leaders.push({
                suit: card.suit,
                charges: LEADER_CHARGES,
                permanent: false
            });

            setStatus(
                `👑 ${player.name} führt jetzt zusätzlich den Anführer (${card.symbol} ${card.suit}) ` +
                `für ${LEADER_CHARGES} Aktionen (+${LEADER_BONUS})! ` +
                `(Aktiv: ${leaders.length})`
            );

            break;
        }


        // EXTRALEBEN
        case "life":
            player.lives++;
            recordStat(player, "healedLives", 1);

            setStatus(
                `${player.name} erhält ein Extraleben!`
            );

            break;


        // KANONE
        case "cannon": {
            const target = players[targetIndex];

            const amount = Math.min(2, target.hand.length);

            const randomCards = shuffle(target.hand)
                .slice(0, amount);

            randomCards.forEach(c => {
                removeCard(target, c);
                discard.push(c);
            });

            setStatus(
                `${target.name} wurde von der Kanone getroffen ` +
                `und muss ${amount} Karten ablegen!`
            );

            break;
        }


        // PHALANX
        case "phalanx":
            drawCards(player, 2);

            setStatus(
                `${player.name} zieht sofort 2 zusätzliche Karten!`
            );

            break;


        // PEST
        case "plague": {
            const target = players[targetIndex];

            target.plaguePenalty = Math.max(
                target.plaguePenalty || 0,
                2
            );

            setStatus(
                `Pest trifft ${target.name}! ` +
                `Seine Verteidigungskarten sind bei seiner nächsten ` +
                `Verteidigung um 2 geschwächt.`
            );

            break;
        }


        // NARR
        case "joker": {
            const availableSuits = SUITS.filter(
                suit => suit.name !== trump.name
            );

            trump = availableSuits[
                Math.floor(Math.random() * availableSuits.length)
            ];

            setStatus(
                `${player.name} spielt den Narren! ` +
                `Die neue Trumpffarbe ist ${trump.name} ${trump.symbol}.`
            );

            break;
        }


        // MAGIER
        case "magician": {
            const target = players[targetIndex];

            const oldCards = [...target.hand];

            oldCards.forEach(c => {
                discard.push(c);
            });

            target.hand = [];

            drawCards(target, 6);

            setStatus(
                `Der Magier trifft ${target.name}! ` +
                `${oldCards.length} Karten wurden abgelegt. ` +
                `${target.name} zieht 6 neue Karten.`
            );

            break;
        }


        // BLITZ
        case "lightning": {
            let hitPlayers = 0;
            let lostCards = 0;

            players.forEach((target, index) => {
                if (
                    !target.alive ||
                    index === currentPlayer ||
                    areTeammates(player, target) ||
                    target.hand.length === 0
                ) {
                    return;
                }

                const randomIndex = Math.floor(
                    Math.random() * target.hand.length
                );

                const lostCard = target.hand[randomIndex];

                removeCard(target, lostCard);
                discard.push(lostCard);

                hitPlayers++;
                lostCards++;
            });

            setStatus(
                `⚡ Der Blitz trifft ${hitPlayers} Gegner! ` +
                `${lostCards} Karten wurden abgelegt.`
            );

            break;
        }


        // SCHATZ
        case "treasure":
            drawCards(player, 3);

            discardMode = true;

            setStatus(
                `${player.name} findet einen Schatz! ` +
                `Drei Karten gezogen. Wähle eine Karte zum Abwerfen.`
            );

            break;


        // ZEITSTOPP
        case "timestop": {
            const target = players[targetIndex];

            target.actionsToSkip = Math.min(
                MAX_ACTIONS,
                (target.actionsToSkip || 0) + 1
            );

            setStatus(
                `⌛ ${target.name} verliert eine Aktion in seinem nächsten Zug!`
            );

            break;
        }


        // TAUSCH
        case "swap": {
            const target = players[targetIndex];

            const oldHand = player.hand;

            player.hand = target.hand;
            target.hand = oldHand;

            setStatus(
                `🔄 ${player.name} tauscht seine Hand mit ${target.name}!`
            );

            break;
        }
    }

    if (card.effect !== "leader") {
        tickLeader(player);
    }

    checkWinner();

    if (!gameOver) render();
}


// ========================================
// SCHATZ: KARTE ABWERFEN
// ========================================

function discardSelectedCard(card) {
    if (!discardMode || gameOver || openingRollActive) return;

    const player = players[currentPlayer];

    if (!player.hand.some(c => c.id === card.id)) {
        return;
    }

    removeCard(player, card);
    discard.push(card);

    discardMode = false;

    setStatus(
        `${player.name} wirft ${card.label} ab. Der Schatz ist abgeschlossen!`
    );

    render();
}


// ========================================
// VERTEIDIGUNG PRÜFEN
// ========================================

function canDefend(
    defenseCard,
    attackCard,
    penalty = 0,
    reflected = false,
    defender = null,
    attackBonus = 0
) {
    if (
        defenseCard.special &&
        defenseCard.effect === "shield"
    ) {
        return true;
    }

    if (
        defenseCard.special &&
        defenseCard.effect === "mirror" &&
        !reflected
    ) {
        return true;
    }

    if (defenseCard.special) {
        return false;
    }

    const defenseBonus = getLeaderBonus(defender, defenseCard);
    const effectiveDefenseValue = defenseCard.value + defenseBonus - penalty;
    const effectiveAttackValue = attackCard.value + attackBonus;

    const isAttackTrump = !attackCard.special && attackCard.suit === trump.name;
    const isDefenseTrump = defenseCard.suit === trump.name;

    if (isAttackTrump) {
        return isDefenseTrump && effectiveDefenseValue > effectiveAttackValue;
    }

    if (isDefenseTrump) {
        return true;
    }

    if (
        defenseCard.suit === attackCard.suit &&
        effectiveDefenseValue > effectiveAttackValue
    ) {
        return true;
    }

    return false;
}


// ========================================
// VERTEIDIGEN
// ========================================

function defend(card) {
    if (!pendingDefense || openingRollActive) return;

    const defense = pendingDefense;
    const defender = players[defense.defender];

    const penalty = defense.penalty || 0;
    const attackBonus = defense.attackBonus || 0;

    if (
        !canDefend(
            card,
            defense.card,
            penalty,
            defense.reflected,
            defender,
            attackBonus
        )
    ) {
        setStatus(
            "Diese Karte ist keine gültige Verteidigung!"
        );

        return;
    }

    // SPIEGEL
    if (
        card.special &&
        card.effect === "mirror" &&
        !defense.reflected
    ) {
        const oldAttacker = defense.attacker;
        const oldDefender = defense.defender;

        removeCard(defender, card);
        discard.push(card);

        if (penalty > 0) {
            defender.plaguePenalty = 0;
        }

        tickLeader(defender);

        pendingDefense = {
            attacker: oldDefender,
            defender: oldAttacker,
            card: defense.card,
            attackBonus: attackBonus,
            penalty: players[oldAttacker].plaguePenalty || 0,
            reflected: true
        };

        setStatus(
            `🪞 ${defender.name} reflektiert den Angriff zurück auf ` +
            `${players[oldAttacker].name}!`
        );

        render();

        if (players[oldAttacker].isAI) {
            scheduleAI(runAIDefense);
        }

        return;
    }

    const attacker = players[defense.attacker];
    if (attacker) {
        recordStat(attacker, "failedAttacks", 1);
    }

    if (penalty > 0) {
        defender.plaguePenalty = 0;
    }

    tickLeader(defender);

    removeCard(defender, card);

    discard.push(defense.card);
    discard.push(card);

    pendingDefense = null;

    setStatus(
        card.effect === "shield"
            ? `${defender.name} blockt den Angriff mit dem Schild!`
            : `${defender.name} hat erfolgreich verteidigt!`
    );

    checkWinner();

    if (!gameOver) {
        render();

        const activePlayer = players[currentPlayer];
        if (activePlayer && activePlayer.alive && activePlayer.isAI) {
            scheduleAI(runAITurn);
        }
    }
}


// ========================================
// ANGRIFF NICHT ABWEHREN
// ========================================

document.getElementById("giveUpButton")
    .addEventListener("click", giveUp);

function giveUp() {
    if (!pendingDefense || openingRollActive) return;

    const defense = pendingDefense;
    const defender = players[defense.defender];
    const attacker = players[defense.attacker];

    if (attacker) {
        recordStat(attacker, "successfulAttacks", 1);
    }

    defender.lives--;
    recordStat(defender, "lostLives", 1);
    tickLeader(defender);

    discard.push(defense.card);

    pendingDefense = null;

    if (defense.penalty > 0) {
        defender.plaguePenalty = 0;
    }

    setStatus(`${defender.name} verliert ein Leben!`);

    if (defender.lives <= 0) {
        defender.lives = 0;
        eliminatePlayer(defender);
    }

    checkWinner();

    if (!gameOver) {
        render();

        const activePlayer = players[currentPlayer];
        if (activePlayer && activePlayer.alive && activePlayer.isAI) {
            scheduleAI(runAITurn);
        }
    }
}


// ========================================
// HEILUNG STARTEN
// ========================================

document.getElementById("healButton")
    .addEventListener("click", startHealing);

function startHealing() {
    if (openingRollActive) return;

    const player = players[currentPlayer];

    if (
        discardMode ||
        player.healedThisTurn ||
        player.lives >= MAX_LIVES ||
        !hasActionsLeft() ||
        player.hand.filter(c => !c.special).length < 3
    ) {
        return;
    }

    healingMode = !healingMode;
    selectedCards = [];

    render();
}


// ========================================
// HEILUNGSKARTEN AUSWÄHLEN
// ========================================

function selectHealingCard(card) {
    if (openingRollActive) return;

    const player = players[currentPlayer];

    if (!healingMode || player.healedThisTurn) return;

    if (card.special) {
        setStatus(
            "Sonderkarten können nicht zur Heilung verwendet werden!"
        );

        return;
    }

    const alreadySelected =
        selectedCards.includes(card.id);

    if (alreadySelected) {
        selectedCards = selectedCards.filter(
            id => id !== card.id
        );

    } else {
        if (selectedCards.length >= 3) return;

        if (
            selectedCards.length > 0 &&
            !selectedCards.every(id => {
                const selectedCard = player.hand.find(
                    c => c.id === id
                );

                return selectedCard &&
                    selectedCard.suit === card.suit;
            })
        ) {
            setStatus(
                "Alle drei Karten müssen dieselbe Farbe haben."
            );

            return;
        }

        selectedCards.push(card.id);
    }

    if (selectedCards.length === 3) {
        completeHealing();
        return;
    }

    render();
}


// ========================================
// HEILUNG ABSCHLIESSEN
// ========================================

function completeHealing() {
    const player = players[currentPlayer];

    if (
        player.healedThisTurn ||
        player.lives >= MAX_LIVES ||
        !hasActionsLeft()
    ) {
        return;
    }

    const cards = player.hand.filter(
        card => selectedCards.includes(card.id)
    );

    if (
        cards.length !== 3 ||
        !cards.every(card =>
            !card.special &&
            card.suit === cards[0].suit
        )
    ) {
        return;
    }

    if (!consumeAction()) return;

    cards.forEach(card => {
        removeCard(player, card);
        discard.push(card);
    });

    player.lives++;
    recordStat(player, "healedLives", 1);
    tickLeader(player);

    player.healedThisTurn = true;

    healingMode = false;
    selectedCards = [];

    setStatus(
        `${player.name} hat sich um ein Leben geheilt!`
    );

    render();
}


// ========================================
// ZUG BEENDEN
// ========================================

document.getElementById("endTurnButton")
    .addEventListener("click", () => {
        if (
            gameOver ||
            openingRollActive ||
            pendingDefense ||
            discardMode
        ) return;

        healingMode = false;
        selectedCards = [];

        nextPlayer();
    });


// ========================================
// KARTE ENTFERNEN
// ========================================

function removeCard(player, card) {
    player.hand = player.hand.filter(
        c => c.id !== card.id
    );
}


// ========================================
// SPIELER AUSSCHALTEN
// ========================================

function eliminatePlayer(player) {
    player.alive = false;
    if (!player.stats) {
        player.stats = createPlayerStats();
    }
    if (player.stats.eliminatedOrder === null) {
        eliminationCounter++;
        player.stats.eliminatedOrder = eliminationCounter;
    }
    if (player.stats.eliminatedRound === null) {
        player.stats.eliminatedRound = roundNumber;
    }

    player.leaders = [];
    player.leader = null;

    discard.push(...player.hand);
    player.hand = [];

    advanceRoundIfComplete();

    setStatus(`${player.name} ist ausgeschieden!`);
}


// ========================================
// GEWINNER ERMITTELN
// ========================================

function checkWinner() {
    const alivePlayers = players.filter(
        player => player.alive
    );

    const winningTeam = getWinningTeam();
    const isFinished = isTeamMode()
        ? (winningTeam !== null || alivePlayers.length === 0)
        : alivePlayers.length <= 1;

    if (isFinished) {
        clearOpeningRoll();
        gameOver = true;

        document.getElementById("actions").hidden = true;
        document.getElementById("defenseArea").hidden = true;
        document.getElementById("handPanel").hidden = true;
        document.getElementById("winnerArea").hidden = false;

        let winnerText = "Unentschieden!";
        if (isTeamMode() && winningTeam && TEAM_INFO[winningTeam]) {
            winnerText = `🏆 ${TEAM_INFO[winningTeam].label} hat gewonnen!`;
        } else if (alivePlayers.length === 1) {
            winnerText = `🏆 ${alivePlayers[0].name} hat gewonnen!`;
        }

        document.getElementById("winnerMessage").textContent = winnerText;

        renderPlayers();
        renderLeaderboard();

        return true;
    }

    return false;
}


// ========================================
// KI-PROFILE & ENTSCHEIDUNGSLOGIK
// ========================================

function getAIProfile(player) {
    return AI_PROFILES[player.aiProfile] ? player.aiProfile : "simple";
}

function getSuitHandCounts(player) {
    const counts = {};
    player.hand.forEach(c => {
        if (!c.special && c.suit) {
            counts[c.suit] = (counts[c.suit] || 0) + 1;
        }
    });
    return counts;
}

function isCardProtectedForStrategist(player, card) {
    if (!card) return false;
    if (card.special) {
        return card.effect === "shield" || card.effect === "mirror";
    }
    if (card.suit === trump.name && card.value >= 11) return true;
    const leaders = getPlayerLeaders(player).filter(l => l && (l.permanent || l.charges > 0));
    return leaders.some(l => l.suit === card.suit && card.value >= 12);
}

function chooseAITarget(player = players[currentPlayer], options = {}) {
    const allowTeammates = Boolean(options.allowTeammates);
    const profile = getAIProfile(player);
    const targets = players.filter((p, index) =>
        p.alive &&
        index !== currentPlayer &&
        (allowTeammates || !areTeammates(player, p))
    );
    if (targets.length === 0) return null;

    if (allowTeammates && isTeamMode()) {
        const mates = targets.filter(p => areTeammates(player, p));
        if (mates.length > 0) {
            if (profile === "strategist") {
                mates.sort((a, b) => {
                    const scoreA = a.hand.length * 2 + a.lives * 3;
                    const scoreB = b.hand.length * 2 + b.lives * 3;
                    return scoreA - scoreB;
                });
                return mates[0].id;
            }
            mates.sort((a, b) => a.hand.length - b.hand.length);
            return mates[0].id;
        }
    }

    if (profile === "strategist") {
        let bestId = targets[0].id;
        let bestScore = -Infinity;

        for (const target of targets) {
            let score = 0;

            // Finisher-Bonus: Gegner mit 1 Leben sind priorisiert
            if (target.lives === 1) score += 45;
            else if (target.lives === 2) score += 18;
            else score += (MAX_LIVES - target.lives) * 5;

            // Wenige Handkarten = schwächere Verteidigung
            score += Math.max(0, 6 - target.hand.length) * 6;

            // Aktive Schwächungen ausnutzen
            score += (target.plaguePenalty || 0) * 7;
            score += (target.actionsToSkip || 0) * 5;

            // Im Team-Modus: leichtes Plus für den Gegner, der den eigenen Teamkollegen eher unter Druck setzt
            if (isTeamMode() && target.hand.length <= 3) {
                score += 6;
            }

            if (score > bestScore) {
                bestScore = score;
                bestId = target.id;
            }
        }

        return bestId;
    }

    targets.sort((a, b) => {
        if (profile === "aggressive") {
            if (a.lives !== b.lives) return a.lives - b.lives;
            return a.hand.length - b.hand.length;
        }
        if (profile === "trickster") {
            if (b.hand.length !== a.hand.length) return b.hand.length - a.hand.length;
            return a.lives - b.lives;
        }
        if (profile === "defensive") {
            if (b.hand.length !== a.hand.length) return b.hand.length - a.hand.length;
            return b.lives - a.lives;
        }
        if (a.lives !== b.lives) return a.lives - b.lives;
        return b.hand.length - a.hand.length;
    });

    return targets[0].id;
}

function findAIHealingCards(player) {
    const profile = getAIProfile(player);
    const candidates = [];

    for (const suit of SUITS) {
        const cards = player.hand
            .filter(card => !card.special && card.suit === suit.name)
            .sort((a, b) => a.value - b.value);

        if (cards.length >= 3) {
            candidates.push(cards.slice(0, 3));
        }
    }

    if (candidates.length === 0) return null;

    if (profile === "strategist") {
        const activeLeaderSuits = new Set(
            getPlayerLeaders(player)
                .filter(l => l && (l.permanent || l.charges > 0))
                .map(l => l.suit)
        );

        candidates.sort((a, b) => {
            const scoreSet = set => {
                let s = set.reduce((acc, c) => acc + c.value, 0);
                if (set[0].suit === trump.name) s += 40;
                if (activeLeaderSuits.has(set[0].suit)) s += 25;
                return s;
            };
            return scoreSet(a) - scoreSet(b);
        });
        return candidates[0];
    }

    if (profile === "defensive") {
        candidates.sort((a, b) => {
            const aTrump = a[0].suit === trump.name ? 1 : 0;
            const bTrump = b[0].suit === trump.name ? 1 : 0;
            if (aTrump !== bTrump) return aTrump - bTrump;
            const sumA = a.reduce((acc, c) => acc + c.value, 0);
            const sumB = b.reduce((acc, c) => acc + c.value, 0);
            return sumA - sumB;
        });
    }

    return candidates[0];
}

function getHealThreshold(player) {
    switch (getAIProfile(player)) {
        case "defensive": return 4;
        case "strategist": return 3;
        case "aggressive": return 2;
        case "trickster": return 2;
        default: return 3;
    }
}

function aiHeal(player) {
    const cards = findAIHealingCards(player);

    if (
        !cards ||
        player.lives >= MAX_LIVES ||
        player.healedThisTurn ||
        !hasActionsLeft()
    ) {
        return false;
    }

    if (getAIProfile(player) === "strategist") {
        const hasTrumpInSet = cards.some(c => c.suit === trump.name);
        const hasHighCard = cards.some(c => c.value >= 13);
        // Stratege verbrennt nur ungern Trumpf oder Asse/Könige für 1 Leben, außer er steht kritisch
        if (player.lives >= 3 && (hasTrumpInSet || hasHighCard)) {
            return false;
        }
    }

    if (!consumeAction()) return false;

    cards.forEach(card => {
        removeCard(player, card);
        discard.push(card);
    });

    player.lives++;
    recordStat(player, "healedLives", 1);
    tickLeader(player);
    player.healedThisTurn = true;

    setStatus(`${player.name} heilt sich um ein Leben!`);

    render();

    return true;
}

function chooseAILeaderCard(player) {
    const leaders = player.hand.filter(c => c.effect === "leader");
    if (leaders.length === 0) return null;

    const counts = getSuitHandCounts(player);
    const activeLeaderSuits = new Set(
        getPlayerLeaders(player)
            .filter(l => l && (l.permanent || l.charges > 0))
            .map(l => l.suit)
    );

    leaders.sort((a, b) => {
        const aScore = (counts[a.suit] || 0) * 2
            + (a.suit === trump.name ? 4 : 0)
            - (activeLeaderSuits.has(a.suit) ? 5 : 0);
        const bScore = (counts[b.suit] || 0) * 2
            + (b.suit === trump.name ? 4 : 0)
            - (activeLeaderSuits.has(b.suit) ? 5 : 0);
        return bScore - aScore;
    });

    return leaders[0];
}

function chooseStrategistSpecialCard(player) {
    const cards = player.hand;
    const byEffect = effect => cards.find(c => c.effect === effect);
    const enemies = players.filter((p, idx) =>
        p.alive && idx !== currentPlayer && !areTeammates(player, p)
    );
    const enemyTargetIdx = chooseAITarget(player, { allowTeammates: false });
    const enemyTarget = enemyTargetIdx !== null ? players[enemyTargetIdx] : null;
    const swapTargetIdx = chooseAITarget(player, { allowTeammates: true });
    const swapTarget = swapTargetIdx !== null ? players[swapTargetIdx] : null;

    const remainingActions = MAX_ACTIONS - actionsUsed;
    const suitCounts = getSuitHandCounts(player);
    const hasNormalAttack = cards.some(c => !c.special);

    // 1. Anführer spielen, wenn er echte Treffer-Synergie auf der Hand hat
    const leaderCard = chooseAILeaderCard(player);
    if (leaderCard && (suitCounts[leaderCard.suit] || 0) >= 2) {
        return leaderCard;
    }

    // 2. Extraleben, wenn angeschlagen und Platz vorhanden
    if (player.lives <= 2 && byEffect("life")) {
        return byEffect("life");
    }

    // 3. Pest, wenn Ziel noch keinen Malus hat und noch Aktionen für einen Angriff bleiben
    if (
        enemyTarget &&
        (enemyTarget.plaguePenalty || 0) < 2 &&
        remainingActions >= 2 &&
        byEffect("plague")
    ) {
        return byEffect("plague");
    }

    // 4. Kanone, wenn Gegner noch Karten hat und wir noch Druck aufbauen können
    if (enemyTarget && enemyTarget.hand.length >= 3 && byEffect("cannon")) {
        return byEffect("cannon");
    }

    // 5. Blitz, wenn mehrere Gegner im Spiel sind
    if (enemies.length >= 2 && byEffect("lightning")) {
        const enemiesWithCards = enemies.filter(e => e.hand.length > 0).length;
        if (enemiesWithCards >= 2) return byEffect("lightning");
    }

    // 6. Zeitstopp gegen gefährliche Gegner (viel Handkarten oder viele Leben)
    if (
        enemyTarget &&
        (enemyTarget.actionsToSkip || 0) === 0 &&
        (enemyTarget.lives >= 3 || enemyTarget.hand.length >= 5) &&
        byEffect("timestop")
    ) {
        return byEffect("timestop");
    }

    // 7. Magier nur, wenn Gegner deutlich mehr Karten hat als wir (oder schlechte Hand vermutet wird)
    if (
        enemyTarget &&
        enemyTarget.hand.length >= player.hand.length + 2 &&
        byEffect("magician")
    ) {
        return byEffect("magician");
    }

    // 8. Tausch gezielt einsetzen (schlechte eigene Hand gegen volle Gegnerhand oder Teamkollegen-Rettung)
    if (swapTarget && byEffect("swap")) {
        const isMate = areTeammates(player, swapTarget);
        const myAttackPower = cards.filter(c => !c.special).length;
        if (isMate && player.hand.length >= swapTarget.hand.length + 3 && swapTarget.hand.length <= 2) {
            return byEffect("swap");
        }
        if (!isMate && swapTarget.hand.length >= player.hand.length + 3 && myAttackPower <= 1) {
            return byEffect("swap");
        }
    }

    // 9. Schatz / Phalanx bei knapper Hand oder ohne Angriffsoption
    if (player.hand.length <= 4 && byEffect("treasure")) {
        return byEffect("treasure");
    }
    if (!hasNormalAttack && byEffect("phalanx")) {
        return byEffect("phalanx");
    }

    // 10. Narr nur, wenn wir selbst wenig Trumpf auf der Hand haben
    const myTrumpCount = cards.filter(c => !c.special && c.suit === trump.name).length;
    if (myTrumpCount === 0 && byEffect("joker")) {
        return byEffect("joker");
    }

    return null;
}

function chooseAISpecialCard(player) {
    const profile = getAIProfile(player);
    if (profile === "strategist") {
        return chooseStrategistSpecialCard(player);
    }

    const cards = player.hand;
    const enemyTarget = chooseAITarget(player, { allowTeammates: false });
    const swapTarget = chooseAITarget(player, { allowTeammates: true });
    const byEffect = effect => cards.find(c => c.effect === effect);

    if (profile === "simple") {
        if (player.lives < MAX_LIVES && byEffect("life")) return byEffect("life");
        const leader = chooseAILeaderCard(player);
        if (leader) return leader;
        if (enemyTarget !== null) {
            for (const eff of ["magician", "cannon", "lightning", "timestop", "plague"]) {
                if (byEffect(eff)) return byEffect(eff);
            }
        }
        if (swapTarget !== null && byEffect("swap")) return byEffect("swap");
        if (player.hand.length <= 7 && byEffect("treasure")) return byEffect("treasure");
        if (player.hand.length <= 6 && byEffect("phalanx")) return byEffect("phalanx");
        if (byEffect("joker")) return byEffect("joker");
        return null;
    }

    const priorities = {
        aggressive: ["leader", "cannon", "lightning", "plague", "life", "magician", "timestop", "swap", "phalanx", "treasure", "joker"],
        defensive: ["life", "leader", "phalanx", "treasure", "joker", "timestop", "plague", "magician", "swap", "cannon", "lightning"],
        trickster: ["swap", "joker", "timestop", "magician", "leader", "plague", "treasure", "lightning", "life", "phalanx", "cannon"]
    }[profile];

    for (const eff of priorities) {
        if (eff === "leader") {
            const leader = chooseAILeaderCard(player);
            if (leader) return leader;
            continue;
        }

        const card = byEffect(eff);
        if (!card) continue;

        if (eff === "life" && player.lives >= MAX_LIVES) continue;
        if (eff === "treasure" && player.hand.length > 7) continue;
        if (eff === "phalanx" && player.hand.length > 6) continue;
        if (["cannon", "plague", "magician", "timestop"].includes(eff) && enemyTarget === null) continue;
        if (eff === "swap" && swapTarget === null) continue;

        if (profile === "trickster" && eff === "swap" && swapTarget !== null) {
            const targetPlayer = players[swapTarget];
            if (!areTeammates(player, targetPlayer) && targetPlayer.hand.length <= player.hand.length) continue;
        }

        return card;
    }

    return null;
}

function aiDiscardTreasureCard(player) {
    if (!discardMode || !player.hand.length) return;

    const profile = getAIProfile(player);
    const sorted = [...player.hand].sort((a, b) => {
        if (profile === "strategist") {
            const scoreCard = c => {
                if (c.effect === "mirror" || c.effect === "shield") return 200;
                if (c.effect === "leader") return 140;
                if (c.special) return 90;
                let s = c.value;
                if (c.suit === trump.name) s += 80;
                s += getLeaderBonus(player, c) * 6;
                return s;
            };
            return scoreCard(a) - scoreCard(b);
        }
        if (profile === "defensive") {
            const aKeep = (a.effect === "shield" || a.effect === "mirror" || a.effect === "leader") ? 100 : 0;
            const bKeep = (b.effect === "shield" || b.effect === "mirror" || b.effect === "leader") ? 100 : 0;
            if (aKeep !== bKeep) return bKeep - aKeep;
        }
        if (a.special !== b.special) return a.special ? 1 : -1;
        return a.value - b.value;
    });

    discardSelectedCard(sorted[0]);
}

function chooseAIAttackCard(player) {
    const profile = getAIProfile(player);
    const normalCards = player.hand.filter(card => !card.special);
    if (normalCards.length === 0) return null;

    if (profile === "strategist") {
        const targetIdx = chooseAITarget(player, { allowTeammates: false });
        const target = targetIdx !== null ? players[targetIdx] : null;
        const targetLowCards = target && target.hand.length <= 2;

        const scored = normalCards.map(card => {
            const bonus = getLeaderBonus(player, card);
            const isTrump = card.suit === trump.name;
            let score = card.value + bonus * 2;

            // Trumpf nur bevorzugen, wenn Gegner wenig Karten hat oder wir ihn unter Druck setzen müssen
            if (isTrump) {
                score += targetLowCards ? 16 : -10;
            }

            // Leichter Anreiz, Anführer-Ladungen mit Treffern zu nutzen
            if (bonus > 0) score += 6;

            return { card, score };
        });

        scored.sort((a, b) => b.score - a.score);
        return scored[0].card;
    }

    const nonTrump = normalCards.filter(c => c.suit !== trump.name);
    const pool = (profile === "defensive" && nonTrump.length > 0) ? nonTrump : normalCards;

    pool.sort((a, b) => {
        const aLeader = getLeaderBonus(player, a);
        const bLeader = getLeaderBonus(player, b);
        if (profile === "trickster") {
            return (a.value + aLeader) - (b.value + bLeader);
        }
        return (b.value + bLeader) - (a.value + aLeader);
    });

    return pool[0];
}

function runAITurn() {
    if (gameOver || openingRollActive || pendingDefense) return;

    const player = players[currentPlayer];
    if (!player || !player.alive || !player.isAI) return;

    if (discardMode) {
        aiDiscardTreasureCard(player);
        if (!gameOver) scheduleAI(runAITurn);
        return;
    }

    if (!hasActionsLeft()) {
        setStatus(`${player.name} beendet seinen Zug.`);
        nextPlayer();
        return;
    }

    if (player.lives <= getHealThreshold(player) && !player.healedThisTurn) {
        if (aiHeal(player)) {
            scheduleAI(runAITurn);
            return;
        }
    }

    const special = chooseAISpecialCard(player);
    if (special) {
        const enemyTargetEffects = ["cannon", "plague", "magician", "timestop"];
        const target = special.effect === "swap"
            ? chooseAITarget(player, { allowTeammates: true })
            : chooseAITarget(player, { allowTeammates: false });

        if (enemyTargetEffects.includes(special.effect) || special.effect === "swap") {
            if (target === null) {
                nextPlayer();
                return;
            }
            setSelectedTarget(target);
        }

        playSpecialCard(special);
        if (!gameOver && !pendingDefense) {
            scheduleAI(runAITurn);
        }
        return;
    }

    const attackCard = chooseAIAttackCard(player);
    const target = chooseAITarget(player, { allowTeammates: false });

    if (attackCard && target !== null) {
        setSelectedTarget(target);
        attack(attackCard);
        return;
    }

    setStatus(`${player.name} beendet seinen Zug.`);
    nextPlayer();
}

function runAIDefense() {
    if (!pendingDefense || gameOver || openingRollActive) return;

    const defender = players[pendingDefense.defender];
    if (!defender || !defender.isAI) return;

    const profile = getAIProfile(defender);
    const penalty = pendingDefense.penalty || 0;
    const attackBonus = pendingDefense.attackBonus || 0;
    const validCards = defender.hand.filter(card =>
        canDefend(card, pendingDefense.card, penalty, pendingDefense.reflected, defender, attackBonus)
    );

    if (validCards.length === 0) {
        giveUp();
        return;
    }

    if (profile === "strategist") {
        const attacker = players[pendingDefense.attacker];
        const attackPower = pendingDefense.card.value + attackBonus;
        const isCriticalLife = defender.lives <= 2;

        // Bei hohen Leben & schwachem Angriff lieber einstecken als Trumpf/Schild/Spiegel zu opfern
        if (!isCriticalLife && attackPower <= 6 && !pendingDefense.card.special) {
            const hasCheapNormal = validCards.some(
                c => !c.special && c.suit !== trump.name && c.value <= 10
            );
            if (!hasCheapNormal) {
                giveUp();
                return;
            }
        }

        validCards.sort((a, b) => {
            const cost = card => {
                if (card.special && card.effect === "mirror") {
                    if (attacker && attacker.lives <= 2) return 15;
                    return isCriticalLife ? 25 : 120;
                }
                if (card.special && card.effect === "shield") {
                    return isCriticalLife ? 30 : 110;
                }
                const isTrump = card.suit === trump.name;
                const bonus = getLeaderBonus(defender, card);
                return (isTrump ? 75 : 0) + card.value - bonus * 2;
            };
            return cost(a) - cost(b);
        });

        defend(validCards[0]);
        return;
    }

    if (profile === "defensive" && defender.lives >= 4 && pendingDefense.card.value <= 4) {
        const onlySpecials = validCards.every(c => c.special);
        if (onlySpecials) {
            giveUp();
            return;
        }
    }

    validCards.sort((a, b) => {
        const score = card => {
            if (card.special && card.effect === "mirror") {
                return profile === "trickster" ? 1 : 90;
            }
            if (card.special && card.effect === "shield") {
                return profile === "defensive" ? 95 : 70;
            }
            const isTrump = card.suit === trump.name;
            if (profile === "defensive" && isTrump) return 80 + card.value;
            return (isTrump ? 50 : 0) + card.value;
        };
        return score(a) - score(b);
    });

    defend(validCards[0]);
}


// ========================================
// STATUSMELDUNGEN
// ========================================

function setStatus(message) {
    document.getElementById("status").textContent = message;
}


// ========================================
// NAMEN SICHER DARSTELLEN
// ========================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}
