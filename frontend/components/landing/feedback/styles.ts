// The form lives in a shadow root (FeedbackDeck.tsx), so these short class names never meet the rest of the app.
export const STYLES = `
:host {
  display: block; color-scheme: light; color: var(--ink); font: 1.0625rem/1.45 "Inter Variable", system-ui, sans-serif; text-align: left;
  -webkit-tap-highlight-color: transparent;
  --ink: #172b36; --soft: #566874; --teal: #157873; --mint: #e9f5f2; --line: #83918f; --red: #b42332;
}
* { box-sizing: border-box; min-width: 0; }
button, input, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }
:focus-visible { outline: 3px solid #38bfa7; outline-offset: 3px; }
h3:focus { outline: 0; }

.app { position: relative; min-height: 770px; scroll-margin-top: 80px; display: flex; flex-direction: column; overflow: clip; padding: 14px 14px 18px; border-radius: 24px; }
.sky { position: absolute; inset: 0; overflow: hidden; }
.floater { position: absolute; border-radius: 999px; background: linear-gradient(90deg, #ffffff1c 50%, #ffffff0d 50%); }
.top, .deck { position: relative; width: 100%; max-width: 480px; margin-inline: auto; }

.bar { display: flex; align-items: center; justify-content: space-between; color: #fff; min-height: 44px; }
.bar strong { display: flex; align-items: center; gap: 10px; font-weight: 600; }
.count { display: flex; align-items: center; gap: 5px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 99px; background: #0c292f59; color: #fff; font-variant-numeric: tabular-nums; }
.count:focus-visible, .strip :focus-visible { outline-color: #fff; }
.roll { position: relative; display: inline-block; height: 1.45em; width: 2ch; overflow: hidden; }
.roll b { position: absolute; right: 0; font-weight: 600; }

.strip { margin-top: 10px; }
.strip p { margin: 0 0 6px; color: #fff; font-weight: 500; }
.strip nav { display: flex; gap: 6px; padding: 5px 8px; border-radius: 16px; background: linear-gradient(160deg, #e3ebeb, #b9c9ca); }
.blister { position: relative; flex: 1; height: 44px; padding: 0; border: 0; background: none; border-radius: 14px; }
.well { position: absolute; inset: 8px 0; border-radius: 99px; background: #a3b6b8; box-shadow: inset 0 2px 4px #6f8689; display: grid; place-items: center; }
[data-done] .well { background: var(--teal); box-shadow: inset 0 3px 5px #0c4c49; }
.well svg { width: 18px; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.blister[aria-current=step] .well { outline: 2.5px solid #123b43; outline-offset: 1.5px; }
.pill { position: absolute; inset: 12px 4px; z-index: 6; pointer-events: none; border-radius: 99px; background: linear-gradient(90deg, #fff 50%, var(--pill) 50%); box-shadow: inset 0 -3px 0 #172b3624, 0 1px 2px #172b3655; }
.s0 { --pill: #f28b82; } .s1 { --pill: #38bfa7; } .s2 { --pill: #e9b04d; } .s3 { --pill: #9b8cf0; }

.deck { flex: 1; display: flex; flex-direction: column; justify-content: center; }
.top { z-index: 4; }
.buddy { height: 78px; margin-top: 12px; display: flex; justify-content: center; align-items: flex-start; }
.buddy svg { width: 104px; flex: none; overflow: visible; }
[data-big] .buddy { height: 122px; } [data-big] .buddy svg { width: 150px; }
.arm { transform-origin: 58px 100px; animation: wave 4.5s ease-in-out infinite; }
.eyes { transform-origin: 100px 56px; animation: blink 5s infinite; }
@keyframes wave { 0%, 60%, 100% { transform: rotate(0); } 70%, 90% { transform: rotate(18deg); } 80% { transform: rotate(-8deg); } }
@keyframes blink { 0%, 94%, 100% { transform: scaleY(1); } 97% { transform: scaleY(.1); } }

.cards { position: relative; display: grid; margin-bottom: 22px; }
.under { transform-origin: 50% 100%; position: absolute; inset: 0; border-radius: 28px; background: #fff; }
.under.one { transform: translateY(11px) scale(.95); opacity: .5; } .under.two { transform: translateY(21px) scale(.9); opacity: .25; }
.card { grid-area: 1 / 1; position: relative; z-index: 2; display: grid; }
.card-face { display: flex; flex-direction: column; background: #fff; border-radius: 28px; padding: 24px 18px 16px; box-shadow: 0 18px 40px -18px #0c292f99; touch-action: pan-y; }
h3 { margin: 0 0 18px; padding: 0 4px; font-weight: 600; font-size: clamp(25px, 7vw, 32px); line-height: 1.14; letter-spacing: -.02em; text-wrap: balance; }
.w { display: inline-block; }
fieldset { border: 0; margin: 0; padding: 0; } legend { padding: 0; }
.options { display: grid; gap: 10px; }
.option { position: relative; display: flex; align-items: center; gap: 14px; min-height: 60px; padding: 8px 16px; border-radius: 18px; border: 1.5px solid var(--line); overflow: hidden; cursor: pointer; user-select: none; -webkit-user-select: none; }
.option[data-on] { border-color: var(--teal); box-shadow: inset 0 0 0 1px var(--teal); }
.option:has(:focus-visible) { outline: 3px solid #38bfa7; outline-offset: 2px; }
.option input { position: absolute; opacity: 0; pointer-events: none; }
.option > span:last-child, .tick { position: relative; }
.ink { position: absolute; width: 30px; height: 30px; margin: -15px; border-radius: 50%; background: var(--mint); }
.tick { flex: none; width: 28px; height: 28px; border: 2px solid var(--line); border-radius: 10px; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
[data-on] .tick { background: var(--teal); border-color: var(--teal); }

.lead { margin: -6px 4px 20px; color: var(--soft); }
.field { position: relative; display: block; margin-bottom: 12px; }
.field input, .field textarea { display: block; width: 100%; min-height: 60px; padding: 25px 16px 7px; border: 1.5px solid var(--line); border-radius: 18px; background: #fff; appearance: none; }
.field textarea { min-height: 170px; padding-top: 34px; resize: none; }
.field :is(input, textarea):focus { outline: 0; border-color: var(--teal); box-shadow: 0 0 0 4px #cfe7e1; }
.field span { position: absolute; left: 17px; top: 17px; color: var(--soft); pointer-events: none; transform-origin: 0 0; transition: transform .2s, color .2s; }
.field :focus ~ span, .field :not(:placeholder-shown) ~ span, .field [type=date] ~ span { transform: translateY(-10px) scale(.8); color: var(--teal); }
.chars { margin: -4px 4px 0; text-align: right; color: var(--soft); font-size: 14px; font-variant-numeric: tabular-nums; }

.btn { min-height: 54px; padding: 0 28px; border: 0; border-radius: 18px; background: var(--teal); color: #fff; font-weight: 600; }
.btn.quiet { background: none; color: var(--ink); } .btn.quiet:hover { background: var(--mint); }
.btn.wide { width: 100%; }
.btn[disabled] { cursor: progress; opacity: .8; }
.row { display: flex; justify-content: space-between; margin-top: 12px; }
.foot { margin-top: 8px; }
.note { margin: 14px 4px 6px; color: var(--soft); font-size: 15px; text-align: center; }
.msg p { margin: 12px 4px 8px; color: var(--red); font-weight: 500; }
.spin { display: inline-block; width: 16px; height: 16px; margin: 0 0 -2px 8px; border: 2.5px solid #ffffff66; border-top-color: #fff; border-radius: 50%; animation: spin .7s linear infinite; }
@keyframes spin { to { transform: rotate(1turn); } }
.trap { position: absolute; left: -9999px; }

.sheet-root { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: none; overflow: hidden; color: inherit; }
.sheet-root::backdrop { background: none; }
.shade { position: absolute; inset: 0; background: #0c292fb3; }
.sheet { position: absolute; bottom: -60px; left: 0; right: 0; max-width: 480px; margin: auto; padding: 10px 18px calc(76px + env(safe-area-inset-bottom)); border-radius: 28px 28px 0 0; background: linear-gradient(170deg, #eef3f3, #c3d1d2); touch-action: none; }
.grip { display: block; width: 44px; height: 5px; margin: 0 auto 8px; border-radius: 9px; background: #6f8689; }
.sheet h4 { margin: 12px 0 4px; font-size: 16px; font-weight: 600; }
.pack { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px 10px; }
.sheet .btn { margin-top: 18px; }
.burst { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 9; }
.burst i { position: absolute; left: calc(50% - 17px); top: 42%; width: 34px; height: 15px; border-radius: 99px; background: linear-gradient(90deg, #fff 50%, var(--pill) 50%); box-shadow: 0 0 0 1px #172b3622; }
.burst .mini { width: 18px; height: 8px; }

@media (max-height: 700px) { .buddy { height: 52px; margin-top: 8px; } .buddy svg { width: 84px; } .option { min-height: 54px; } }
@media (prefers-reduced-motion: reduce) { .arm, .eyes { animation: none; } .field span { transition: none; } }
@media (max-height: 640px) {
  .sheet { max-height: calc(100% + 52px); overflow-y: auto; touch-action: pan-y; }
  .sheet .blister { height: 38px; } .sheet h4 { margin-top: 6px; } .sheet .btn { margin-top: 10px; }
}
@media (min-width: 700px) { .app { padding-block: 24px 28px; } }
`;
