// ==========================================
// クラス定義
// ==========================================
class Dungeon {
    constructor(id, data, rawData) {
        this.id = id;
        this.name = data.name;
        this.desc = data.desc;
        this.maxFloors = data.maxFloors;
        this.type = data.type || "normal";
        this.words = data.words || [];
        this.sources = data.sources || [];
        this.rawData = rawData; // combo生成用に全体データを保持
    }

    getRandomWord() {
        if (this.type === "combo") {
            // 指定された2つのダンジョンから単語を1つずつ抽出して合体させる
            const list1 = this.rawData[this.sources[0]].words;
            const list2 = this.rawData[this.sources[1]].words;
            const w1 = list1[Math.floor(Math.random() * list1.length)];
            const w2 = list2[Math.floor(Math.random() * list2.length)];
            
            return {
                word: `${w1.word} ${w2.word}`, // 例: "BLUE TIGER" (スペース区切り)
                jpn: `${w1.jpn}の${w2.jpn}`    // 例: "青のトラ"
            };
        } else {
            // 通常のダンジョン
            const randomIndex = Math.floor(Math.random() * this.words.length);
            return this.words[randomIndex];
        }
    }

    getClearBonus() {
        if (this.type === "combo") {
            return this.maxFloors * 5; // 複合ダンジョンは特別ボーナス (階層×5)
        }
        return this.words.length; // 通常は単語リストの数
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
let isBattleActive = false;

// ==========================================
// DOM要素
// ==========================================
const startScreen = document.getElementById("start-screen");
const gameScreen = document.getElementById("game-screen");
const dungeonListContainer = document.getElementById("dungeon-list");

const startLvDisplay = document.getElementById("start-lv");
const startExpDisplay = document.getElementById("start-exp");
const playerLvDisplay = document.getElementById("player-lv");
const floorDisplay = document.getElementById("current-floor");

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
        maxMP: maxMP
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
    }
}

btnResetSave.addEventListener("click", () => {
    if (confirm("セーブデータを消去して最初からやり直しますか？")) {
        localStorage.removeItem("wordry_save");
        playerLevel = 1;
        playerEXP = 0;
        maxHP = 6;
        maxMP = 3;
        updateTownStatus();
        alert("データを初期化しました。");
    }
});

// ==========================================
// 初期化・起動
// ==========================================
async function loadWordsAndStart() {
    try {
        const response = await fetch("words.json?" + new Date().getTime());
        if (!response.ok) throw new Error("Network response was not ok");
        const rawData = await response.json();
        
        for (const key in rawData) {
            dungeons[key] = new Dungeon(key, rawData[key], rawData);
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
        btn.innerHTML = `${dungeon.name} <span style="font-size:0.9rem; color:#9ca3af;">(${dungeon.desc}) / B${dungeon.maxFloors}F</span>`;
        
        btn.addEventListener("click", () => {
            currentDungeon = dungeon; 
            startScreen.classList.add("hidden");
            gameScreen.classList.remove("hidden");
            startNewDungeon();
        });
        
        dungeonListContainer.appendChild(btn);
    }
}

function initKeyboard() {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    alphabet.forEach(letter => {
        const button = document.createElement("button");
        button.id = `key-${letter}`;
        button.textContent = letter;
        button.className = "key-btn";
        button.addEventListener("click", () => handleGuess(letter));
        keyboard.appendChild(button);
    });
}

// ==========================================
// レベルアップ処理
// ==========================================
function checkLevelUp() {
    let oldLevel = playerLevel;

    if (playerEXP >= 100) playerLevel = 5;
    else if (playerEXP >= 60) playerLevel = 4;
    else if (playerEXP >= 30) playerLevel = 3;
    else if (playerEXP >= 10) playerLevel = 2;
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
function startNewDungeon() {
    playerHP = maxHP;
    playerMP = maxMP;
    currentBattle = 1;
    battleLog.innerHTML = "";
    addLog(`【${currentDungeon.name} に入った】`, "system");
    addLog(`地下${currentDungeon.maxFloors}階のモンスターをすべて討伐せよ。`);
    
    startBattle();
}

function startBattle() {
    isBattleActive = true;
    
    const wordData = currentDungeon.getRandomWord();
    currentWord = wordData.word.toUpperCase();
    currentJpn = wordData.jpn || "";
    guessedLetters = [];

    floorDisplay.textContent = currentBattle;
    actionBtn.classList.add("hidden");
    
    addLog(`--- B${currentBattle}F ---`, "system");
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
    playerHP = Math.min(maxHP, playerHP + 2);
    addLog("『ヒール』を唱えた！ 光が傷を癒やす！ HP+2", "magic");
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
        playerEXP += 1;
        const jpnText = currentJpn ? `（${currentJpn}）` : "";
        addLog(`真の名『${currentWord}』${jpnText}を暴いた！`, "victory");
        addLog(`モンスターを討伐した！ (EXP+1)`, "victory");
        
        checkLevelUp();
        disableAllButtons();
        
        if (currentBattle >= currentDungeon.maxFloors) {
            const clearBonus = currentDungeon.getClearBonus();
            playerEXP += clearBonus;
            
            addLog(`【${currentDungeon.name} を踏破した！】`, "system");
            addLog(`踏破ボーナス！ 経験値を ${clearBonus} 獲得した！`, "system");
            
            checkLevelUp();
            actionBtn.textContent = "街へ帰還する";
            actionBtn.onclick = returnToTown;
        } else {
            actionBtn.textContent = "次の階層へ進む (NEXT)";
            actionBtn.onclick = () => { currentBattle++; startBattle(); };
        }
        actionBtn.classList.remove("hidden");

    } else if (playerHP <= 0) {
        isBattleActive = false;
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
