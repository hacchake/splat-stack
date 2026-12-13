const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./game-BiHLFF6R.js","./formats-CFcTMDcs.js","./preload-helper-DclECHGd.js","./game-owR7a-mv.css"])))=>i.map(i=>d[i]);
import"./modulepreload-polyfill-P2Xu9kJm.js";import{t as e}from"./preload-helper-DclECHGd.js";var t=new URLSearchParams(location.search).get(`play`);function n(){document.getElementById(`game-select`)?.remove(),e(()=>import(`./game-BiHLFF6R.js`),__vite__mapDeps([0,1,2,3]),import.meta.url)}function r(){location.href=`./fight.html`}if(t===`world`)n();else if(t===`fight`)r();else{let e=document.createElement(`div`);e.id=`game-select`,e.innerHTML=`
    <div class="gs-inner">
      <h1>Splat Stack <span>GAMES</span></h1>
      <p class="gs-lead">遊ぶゲームを選んでください</p>
      <div class="gs-cards">
        <button class="gs-card world" data-go="world">
          <div class="gs-art" aria-hidden="true">
            <i style="--x:28%;--y:58%;--c:#6fd3ff"></i><i style="--x:44%;--y:48%;--c:#ffb547"></i><i style="--x:62%;--y:60%;--c:#9be36b"></i><i style="--x:52%;--y:70%;--c:#ff7b9c"></i>
          </div>
          <b>Splat Stack World</b>
          <span class="gs-sub">VRAM防衛バトル・性能比較・ジオラマ・図鑑</span>
          <span class="gs-desc">3DGS・ガウシアン・スタック・スプライトスタックの3方式を混ぜて描く 2.5D の世界。乗り物でモンスターを倒しながら、方式ごとの重さを見比べます。</span>
          <span class="gs-go">▶ 遊ぶ</span>
        </button>
        <button class="gs-card fight" data-go="fight">
          <div class="gs-art" aria-hidden="true">
            <i class="f1"></i><i class="f2"></i><i class="spark"></i>
          </div>
          <b>ボクセル格闘</b>
          <span class="gs-sub">1人（対コンピューター）・2人・観戦</span>
          <span class="gs-desc">7〜8頭身の2人が骨で動き、毎コマ マス（ボクセル）に直して描かれる 3D 格闘。当たり判定は骨そのもの。文字（ASCII）でも描けます。</span>
          <span class="gs-go">▶ 遊ぶ</span>
        </button>
      </div>
      <p class="gs-foot"><a href="./index.html">🔧 Splat Stack 本体（変換ツール）へ</a></p>
    </div>`,document.body.appendChild(e),e.querySelector(`[data-go="world"]`).addEventListener(`click`,n),e.querySelector(`[data-go="fight"]`).addEventListener(`click`,r),e.querySelector(`[data-go="world"]`).focus(),e.addEventListener(`keydown`,t=>{(t.key===`ArrowLeft`||t.key===`ArrowRight`)&&e.querySelector(`[data-go="${t.key===`ArrowLeft`?`world`:`fight`}"]`)?.focus()})}