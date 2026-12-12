// ==========================================
// クラス定義
// ==========================================
class Dungeon {
    constructor(data, pool) {
        this.id = data.id;
        this.name = data.name;
        this.desc = data.desc;
        this.maxFloors = data.maxFloors;
        this.unlockAfter = data.unlockAfter || null;
        this.questionsPerFloor = data.questionsPerFloor || 10;
        this.finalFloorQuestions = data.finalFloorQuestions || this.questionsPerFloor;
        this.words = pool; // 出題プール（words.jsonの単語マスターから絞り込み済み）
        this.usedWords = new Set();
    }

    resetQueue() {
        this.usedWords = new Set();
    }

    // 第N階層では tier 1〜N の単語が出題される（階層が進むほど範囲が広がる）
    getRandomWord(floor) {
        let pool = this.words.filter(w => (w.tier || 1) <= floor && !this.usedWords.has(w.word));
        if (pool.length === 0) pool = this.words.filter(w => (w.tier || 1) <= floor);
        const word = pool[Math.floor(Math.random() * pool.length)];
        this.usedWords.add(word.word);
        return word;
    }

    getClearBonus() {
        return this.maxFloors * 2; // 踏破ボーナスは階層×2
    }

    // 各階層の出題数（最下層だけ多い）
    getQuestionCount(floor) {
        return floor >= this.maxFloors ? this.finalFloorQuestions : this.questionsPerFloor;
    }
}

// ==========================================
// グローバル変数
// ==========================================
let dungeons = {}; 
let currentDungeon = null; 

let currentWord = "";
let currentJpn = "";
let guessedLetters = [];

let playerEXP = 0;
let playerLevel = 1;
let playerHP = 6;
let playerMP = 3;
let maxHP = 6;
let maxMP = 3;

let currentBattle = 1;
let currentQuestion = 1;
let isBattleActive = false;
let clearedDungeons = [];
let dungeonProgress = {}; // { dungeonId: { bestReached, bestCleared } }
let foundWords = []; // 見つけた単語（討伐成功＋敗北時に正解を見たもの）
let allWords = [];

// ==========================================
// DOM要素
// ==========================================
const startScreen = document.getElementById("start-screen");
const floorScreen = document.getElementById("floor-screen");
const settingsScreen = document.getElementById("settings-screen");
const gameScreen = document.getElementById("game-screen");
const dungeonListContainer = document.getElementById("dungeon-list");

const startLvDisplay = document.getElementById("start-lv");
const startExpDisplay = document.getElementById("start-exp");
const playerLvDisplay = document.getElementById("player-lv");
const floorDisplay = document.getElementById("current-floor");
const questionDisplay = document.getElementById("current-question");

const hpDisplay = document.getElementById("player-hp");
const maxHpDisplay = document.getElementById("max-hp");
const mpDisplay = document.getElementById("player-mp");
const maxMpDisplay = document.getElementById("max-mp");

const wordDisplay = document.getElementById("word-display");
const battleLog = document.getElementById("battle-log");
const keyboard = document.getElementById("keyboard");
const actionBtn = document.getElementById("action-btn");

const btnHeal = document.getElementById("btn-heal");
const btnReveal = document.getElementById("btn-reveal");
const btnErase = document.getElementById("btn-erase");
const btnResetSave = document.getElementById("btn-reset-save");

// ==========================================
// セーブ＆ロード
// ==========================================
function saveGame() {
    const saveData = {
        level: playerLevel,
        exp: playerEXP,
        maxHP: maxHP,
        maxMP: maxMP,
        clearedDungeons: clearedDungeons,
        dungeonProgress: dungeonProgress,
        foundWords: foundWords
    };
    localStorage.setItem("wordry_save", JSON.stringify(saveData));
}

function loadGame() {
    const saved = localStorage.getItem("wordry_save");
    if (saved) {
        const saveData = JSON.parse(saved);
        playerLevel = saveData.level || 1;
        playerEXP = saveData.exp || 0;
        maxHP = saveData.maxHP || 6;
        maxMP = saveData.maxMP || 3;
        clearedDungeons = saveData.clearedDungeons || [];
        dungeonProgress = saveData.dungeonProgress || {};
        foundWords = saveData.foundWords || [];
    }
}

btnResetSave.addEventListener("click", () => {
    if (confirm("セーブデータを消去して最初からやり直しますか？")) {
        localStorage.removeItem("wordry_save");
        playerLevel = 1;
        playerEXP = 0;
        maxHP = 6;
        maxMP = 3;
        clearedDungeons = [];
        dungeonProgress = {};
        foundWords = [];
        updateTownStatus();
        setupStartScreen();
        alert("データを初期化しました。");
    }
});

// ==========================================
// 初期化・起動
// ==========================================
async function loadWordsAndStart() {
    try {
        const response = await fetch("words.json?v=14");
        if (!response.ok) throw new Error("Network response was not ok");
        const rawData = await response.json();

        allWords = rawData.words;
        // 単語マスター（Basic English 750語）から、ダンジョン定義の条件でプールを作る
        for (const def of rawData.dungeons) {
            const pool = rawData.words.filter(w =>
                (!w.dungeon || w.dungeon === def.id) &&
                (!def.groups || def.groups.includes(w.group)) &&
                (!def.pos || def.pos.includes(w.pos))
            );
            dungeons[def.id] = new Dungeon(def, pool);
        }
        
        loadGame();
        initKeyboard();
        updateTownStatus();
        setupStartScreen();
    } catch (error) {
        startScreen.innerHTML = `<h1 class="title">Wordry</h1><p class="start-desc" style="color:#ef4444;">魔導書(words.json)の読み込みに失敗した...</p>`;
        console.error("Error loading words:", error);
    }
}

function setupStartScreen() {
    dungeonListContainer.innerHTML = ""; 

    for (const key in dungeons) {
        const dungeon = dungeons[key];
        const btn = document.createElement("button");
        btn.className = "btn-dungeon";
        const locked = dungeon.unlockAfter && !clearedDungeons.includes(dungeon.unlockAfter);
        const cleared = clearedDungeons.includes(dungeon.id);
        const best = (dungeonProgress[dungeon.id] || {}).bestReached || 0;
        if (locked) {
            btn.disabled = true;
            btn.innerHTML = `🔒 ${dungeon.name}`;
        } else {
            const bestText = cleared ? "踏破済" : (best > 0 ? `最高到達 B${best}F` : "未踏破");
            btn.innerHTML = `${cleared ? "✅ " : ""}${dungeon.name} <span style="font-size:0.9rem; color:#9ca3af;">${bestText}</span>`;
            btn.addEventListener("click", () => openFloorSelect(dungeon));
        }

        dungeonListContainer.appendChild(btn);
    }
}

function initKeyboard() {
    // QWERTY配列（パソコンのキーボードと同じ並び）
    const rows = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
    rows.forEach(rowLetters => {
        const row = document.createElement("div");
        row.className = "keyboard-row";
        rowLetters.split("").forEach(letter => {
            const button = document.createElement("button");
            button.id = `key-${letter}`;
            button.textContent = letter;
            button.className = "key-btn";
            button.addEventListener("click", () => handleGuess(letter));
            row.appendChild(button);
        });
        keyboard.appendChild(row);
    });
}

// ==========================================
// レベルアップ処理
// ==========================================
function checkLevelUp() {
    let oldLevel = playerLevel;

    if (playerEXP >= 600) playerLevel = 5;
    else if (playerEXP >= 360) playerLevel = 4;
    else if (playerEXP >= 180) playerLevel = 3;
    else if (playerEXP >= 60) playerLevel = 2;
    else playerLevel = 1;

    if (playerLevel > oldLevel) {
        addLog(`【レベルアップ！】 Lv.${playerLevel} になった！`, "system");
        
        for (let lv = oldLevel + 1; lv <= playerLevel; lv++) {
            if (lv === 2) applyStatBonus(3, 1);
            if (lv === 3) addLog("新たな魔法『イレイズ』を習得した！", "system");
            if (lv === 4) applyStatBonus(3, 1);
            if (lv === 5) applyStatBonus(6, 2);
        }
        updateStatus();
    }
    saveGame();
}

// ==========================================
// 階層選択・設定画面
// ==========================================
function getProgress(dungeonId) {
    if (!dungeonProgress[dungeonId]) dungeonProgress[dungeonId] = { bestReached: 0, bestCleared: 0 };
    return dungeonProgress[dungeonId];
}

function openFloorSelect(dungeon) {
    currentDungeon = dungeon;
    document.getElementById("floor-dungeon-name").textContent = dungeon.name;
    const list = document.getElementById("floor-list");
    list.innerHTML = "";
    const unlockedUpTo = Math.min(dungeon.maxFloors, getProgress(dungeon.id).bestCleared + 1);
    for (let floor = 1; floor <= dungeon.maxFloors; floor++) {
        const btn = document.createElement("button");
        btn.className = "btn-floor";
        if (floor <= unlockedUpTo) {
            btn.textContent = `B${floor}F`;
            btn.addEventListener("click", () => {
                floorScreen.classList.add("hidden");
                gameScreen.classList.remove("hidden");
                startNewDungeon(floor);
            });
        } else {
            btn.textContent = `🔒 B${floor}F`;
            btn.disabled = true;
        }
        list.appendChild(btn);
    }
    startScreen.classList.add("hidden");
    floorScreen.classList.remove("hidden");
}

document.getElementById("btn-floor-back").addEventListener("click", () => {
    floorScreen.classList.add("hidden");
    startScreen.classList.remove("hidden");
});

document.getElementById("btn-settings").addEventListener("click", () => {
    startScreen.classList.add("hidden");
    settingsScreen.classList.remove("hidden");
});

document.getElementById("btn-settings-back").addEventListener("click", () => {
    settingsScreen.classList.add("hidden");
    startScreen.classList.remove("hidden");
});

// ==========================================
// 単語集
// ==========================================
function recordFoundWord(word) {
    if (!foundWords.includes(word)) {
        foundWords.push(word);
        saveGame();
    }
}

const collectionScreen = document.getElementById("collection-screen");

document.getElementById("btn-collection").addEventListener("click", () => {
    const list = document.getElementById("collection-list");
    document.getElementById("collection-count").textContent = `(${foundWords.length}/${allWords.length})`;
    list.innerHTML = "";
    if (foundWords.length === 0) {
        list.innerHTML = `<p style="color:#9ca3af;">まだ見つけた単語はない。</p>`;
    }
    for (const key in dungeons) {
        const dungeon = dungeons[key];
        const found = dungeon.words
            .filter(w => foundWords.includes(w.word))
            .sort((a, b) => (a.tier - b.tier) || a.word.localeCompare(b.word));
        if (found.length === 0) continue;
        const header = document.createElement("div");
        header.className = "collection-section";
        header.textContent = `${dungeon.name} (${found.length}/${dungeon.words.length})`;
        list.appendChild(header);
        for (const w of found) {
            const row = document.createElement("div");
            row.className = "collection-word";
            row.innerHTML = `${w.word} <span class="jpn">${w.jpn}</span>`;
            list.appendChild(row);
        }
    }
    startScreen.classList.add("hidden");
    collectionScreen.classList.remove("hidden");
});

document.getElementById("btn-collection-back").addEventListener("click", () => {
    collectionScreen.classList.add("hidden");
    startScreen.classList.remove("hidden");
});

function applyStatBonus(hpBonus, mpBonus) {
    maxHP += hpBonus;
    maxMP += mpBonus;
    playerHP += hpBonus;
    playerMP += mpBonus;
    addLog(`最大HPが ${hpBonus} 上がった！`, "system");
    addLog(`最大MPが ${mpBonus} 上がった！`, "system");
}

// ==========================================
// 画面更新処理
// ==========================================
function updateTownStatus() {
    startLvDisplay.textContent = playerLevel;
    startExpDisplay.textContent = playerEXP;
}

function updateStatus() {
    playerLvDisplay.textContent = playerLevel;
    hpDisplay.textContent = playerHP;
    maxHpDisplay.textContent = maxHP;
    mpDisplay.textContent = playerMP;
    maxMpDisplay.textContent = maxMP;
    
    updateMagicButtons();
}

function updateWordDisplay() {
    // 長い単語でもはみ出さないよう文字数でフォントサイズを調整
    const len = currentWord.replace(/ /g, "").length;
    wordDisplay.style.fontSize = `${Math.min(1.7, 16 / len)}rem`;
    wordDisplay.innerHTML = currentWord
        .split(" ") // 単語の区切り(スペース)で分割
        .map(word => {
            return word.split("").map(l => (guessedLetters.includes(l) ? l : "_")).join("&nbsp;");
        })
        .join("<br>"); // ★スペースの代わりに改行タグを挿入して2行にする
}

function resetKeyboard() {
    document.querySelectorAll(".key-btn").forEach(btn => {
        btn.disabled = false;
        btn.classList.remove("correct", "wrong", "erased");
    });
}

function updateMagicButtons() {
    btnHeal.disabled = !isBattleActive || playerMP < 1 || playerHP >= maxHP;
    btnReveal.disabled = !isBattleActive || playerMP < 2;
    
    if (playerLevel < 3) {
        btnErase.disabled = true;
        btnErase.innerHTML = "未修得<br>(Lv3)";
    } else {
        btnErase.disabled = !isBattleActive || playerMP < 1;
        btnErase.innerHTML = "イレイズ<br>(1MP)";
    }
}

function addLog(message, type = "") {
    const p = document.createElement("div");
    p.textContent = message;
    if (type) p.className = `log-entry ${type}`;
    else p.className = "log-entry";
    battleLog.appendChild(p);
    battleLog.scrollTop = battleLog.scrollHeight;
}

// ==========================================
// ゲーム進行処理
// ==========================================
function startNewDungeon(startFloor = 1) {
    playerHP = maxHP;
    playerMP = maxMP;
    currentBattle = startFloor;
    currentQuestion = 1;
    currentDungeon.resetQueue();
    battleLog.innerHTML = "";
    addLog(`【${currentDungeon.name} に入った】`, "system");
    addLog(`地下${currentDungeon.maxFloors}階のモンスターをすべて討伐せよ。`);
    
    startBattle();
}

function startBattle() {
    isBattleActive = true;
    const progress = getProgress(currentDungeon.id);
    if (currentBattle > progress.bestReached) {
        progress.bestReached = currentBattle;
        saveGame();
    }
    
    const wordData = currentDungeon.getRandomWord(currentBattle);
    currentWord = wordData.word.toUpperCase();
    currentJpn = wordData.jpn || "";
    guessedLetters = [];

    floorDisplay.textContent = currentBattle;
    if (questionDisplay) questionDisplay.textContent = `(${currentQuestion}/${currentDungeon.getQuestionCount(currentBattle)})`;
    actionBtn.classList.add("hidden");

    addLog(`--- B${currentBattle}F ${currentQuestion}/${currentDungeon.getQuestionCount(currentBattle)} ---`, "system");
    addLog("未知のモンスターが現れた！", "hit");

    updateStatus();
    updateWordDisplay();
    resetKeyboard();
    updateMagicButtons();
}

// ==========================================
// バトル処理（魔法・キー入力）
// ==========================================
btnHeal.addEventListener("click", () => {
    if (!isBattleActive || playerMP < 1 || playerHP >= maxHP) return;
    playerMP -= 1;
    const healAmount = Math.max(1, Math.ceil(maxHP * 0.2)); // 最大HPの20%回復（切り上げ）
    playerHP = Math.min(maxHP, playerHP + healAmount);
    addLog(`『ヒール』を唱えた！ 光が傷を癒やす！ HP+${healAmount}`, "magic");
    updateStatus();
});

btnReveal.addEventListener("click", () => {
    if (!isBattleActive || playerMP < 2) return;
    // ★改修：スペース(空白)は開示候補から除外
    const unrevealedLetters = currentWord.split("").filter(l => l !== " " && !guessedLetters.includes(l));
    if (unrevealedLetters.length === 0) return;
    
    playerMP -= 2;
    const targetLetter = unrevealedLetters[Math.floor(Math.random() * unrevealedLetters.length)];
    guessedLetters.push(targetLetter);
    addLog(`『リヴィール』を唱えた！ 真の名の一部「${targetLetter}」を暴いた！`, "magic");
    const btn = document.getElementById(`key-${targetLetter}`);
    if(btn) { btn.disabled = true; btn.classList.add("correct"); }
    updateStatus();
    updateWordDisplay();
    checkWinLoss();
});

btnErase.addEventListener("click", () => {
    if (!isBattleActive || playerMP < 1 || playerLevel < 3) return;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    const unusedWrongLetters = alphabet.filter(l => !currentWord.includes(l) && !guessedLetters.includes(l));
    if (unusedWrongLetters.length === 0) return;
    
    playerMP -= 1;
    const targetLetter = unusedWrongLetters[Math.floor(Math.random() * unusedWrongLetters.length)];
    guessedLetters.push(targetLetter); 
    addLog(`『イレイズ』を唱えた！ 「${targetLetter}」はハズレだ！`, "magic");
    const btn = document.getElementById(`key-${targetLetter}`);
    if(btn) { btn.disabled = true; btn.classList.add("erased"); }
    updateStatus();
});

function handleGuess(letter) {
    if (!isBattleActive || guessedLetters.includes(letter)) return;
    guessedLetters.push(letter);
    const button = document.getElementById(`key-${letter}`);
    button.disabled = true;

    if (currentWord.includes(letter)) {
        button.classList.add("correct");
        addLog(`「${letter}」の文字が共鳴した！敵にダメージ！`, "hit");
        updateWordDisplay();
        checkWinLoss();
    } else {
        button.classList.add("wrong");
        playerHP--;
        addLog(`「${letter}」は外れだ！敵の反撃！ HP -1`, "damage");
        updateStatus();
        checkWinLoss();
    }
}

function checkWinLoss() {
    // ★改修：スペース(空白)は無条件で正解(true)として扱う
    const hasWon = currentWord.split("").every(letter => letter === " " || guessedLetters.includes(letter));
    
    if (hasWon) {
        isBattleActive = false;
        recordFoundWord(currentWord);
        const gainedEXP = currentWord.replace(/ /g, "").length; // 経験値は単語の文字数
        playerEXP += gainedEXP;
        const jpnText = currentJpn ? `（${currentJpn}）` : "";
        addLog(`真の名『${currentWord}』${jpnText}を暴いた！`, "victory");
        addLog(`モンスターを討伐した！ (EXP+${gainedEXP})`, "victory");
        
        checkLevelUp();
        disableAllButtons();
        
        if (currentQuestion < currentDungeon.getQuestionCount(currentBattle)) {
            // 同じ階層の次の問題へ（回復なし）
            actionBtn.textContent = "次の敵へ (NEXT)";
            actionBtn.onclick = () => { currentQuestion++; startBattle(); };
        } else if (currentBattle >= currentDungeon.maxFloors) {
            const clearBonus = currentDungeon.getClearBonus();
            playerEXP += clearBonus;

            addLog(`【${currentDungeon.name} を踏破した！】`, "system");
            addLog(`踏破ボーナス！ 経験値を ${clearBonus} 獲得した！`, "system");
            if (!clearedDungeons.includes(currentDungeon.id)) {
                clearedDungeons.push(currentDungeon.id);
            }
            getProgress(currentDungeon.id).bestCleared = currentDungeon.maxFloors;

            checkLevelUp();
            saveGame();
            actionBtn.textContent = "街へ帰還する";
            actionBtn.onclick = returnToTown;
        } else {
            // 階層クリア：キャンプで全回復してから次の階層へ
            const progress = getProgress(currentDungeon.id);
            if (currentBattle > progress.bestCleared) progress.bestCleared = currentBattle;
            saveGame();
            playerHP = maxHP;
            playerMP = maxMP;
            addLog(`B${currentBattle}Fを制圧した！`, "system");
            addLog(`キャンプで休息し、HPとMPが全回復した。`, "system");
            updateStatus();
            actionBtn.textContent = "次の階層へ進む (NEXT)";
            actionBtn.onclick = () => { currentBattle++; currentQuestion = 1; startBattle(); };
        }
        actionBtn.classList.remove("hidden");

    } else if (playerHP <= 0) {
        isBattleActive = false;
        recordFoundWord(currentWord);
        addLog(`HPが0になった...。`, "defeat");
        const jpnText = currentJpn ? `（${currentJpn}）` : "";
        addLog(`目の前が真っ暗になった。正解: ${currentWord} ${jpnText}`, "defeat");
        disableAllButtons();
        actionBtn.textContent = "街へ帰還する";
        actionBtn.onclick = returnToTown;
        actionBtn.classList.remove("hidden");
    }
}

function returnToTown() {
    updateTownStatus();
    setupStartScreen();
    saveGame();
    gameScreen.classList.add("hidden");
    startScreen.classList.remove("hidden");
}

function disableAllButtons() {
    document.querySelectorAll(".key-btn, .magic-btn").forEach(btn => {
        btn.disabled = true;
    });
}

loadWordsAndStart();
