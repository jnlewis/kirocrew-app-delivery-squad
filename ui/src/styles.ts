const mono = 'ui-monospace,SFMono-Regular,Menlo,monospace'

export const css = `
.dsq-page{display:flex;flex-direction:column;gap:14px;padding:4px 2px 24px;color:var(--text,#1f2328)}
.dsq-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.dsq-head-text{flex:1;min-width:220px}
.dsq-head h1{margin:0;font-size:18px;line-height:1.2}
.dsq-head p{margin:2px 0 0;font-size:12px;color:var(--muted,#656d76)}
.dsq-mark{width:34px;height:34px;display:grid;place-items:center;flex:none}
.dsq-mark svg{display:block}
.dsq-hint{margin:0;font-size:12px;color:var(--muted,#656d76)}
.dsq-warn{color:var(--warn,#9a6700)}
.dsq-err{font-size:12px;color:var(--danger,#cf222e);overflow-wrap:anywhere}
.dsq-mono,.dsq-page code{font-family:${mono};font-size:12px}
.dsq-page code{padding:1px 6px;border-radius:6px;background:var(--bg-accent,#f6f8fa);border:1px solid var(--border,#d0d7de);color:var(--text,#1f2328)}
.dsq-pad{padding:10px}
.dsq-card{display:flex;flex-direction:column;gap:12px}
.dsq-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.dsq-actions button,.dsq-wizard button{display:inline-flex;align-items:center;gap:6px}

.dsq-lines{display:flex;flex-direction:column;gap:14px}
.dsq-line-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap}
.dsq-line-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dsq-line-title h2{margin:0;font-size:16px}
.dsq-line-meta{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;font-size:12px;align-items:center}
.dsq-line-meta dt{display:flex;align-items:center;gap:5px;color:var(--muted,#656d76)}
.dsq-line-meta dd{margin:0}
.dsq-next strong{font-variant-numeric:tabular-nums;font-weight:600}
.dsq-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.dsq-eng-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.dsq-eng{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--card,transparent);color:var(--text,#1f2328)}
.dsq-eng.is-running{border-color:color-mix(in srgb,var(--ok,#1a7f37) 45%,var(--border,#d0d7de))}
.dsq-eng-title{display:flex;align-items:center;gap:7px;font-weight:600;font-size:13px;flex-wrap:wrap}
.dsq-eng-title .dsq-hint{font-weight:400}
.dsq-eng label,.dsq-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted,#656d76)}
.dsq-eng label input,.dsq-field input{color:var(--text,#1f2328)}
.dsq-eng textarea{font:inherit;font-size:13px;padding:8px;border-radius:8px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);resize:vertical}
.dsq-select{font:inherit;font-size:13px;padding:7px 8px;border-radius:8px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-line-sched{display:flex;flex-direction:column;gap:6px}
.dsq-interval{max-width:320px;padding-top:8px}
.dsq-workspace{max-width:640px;padding-top:8px}
.dsq-err-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}
.dsq-err-link{color:var(--accent,#6e56cf);padding:0;text-decoration:underline}
.dsq-ok{color:var(--ok,#1a7f37)}
.dsq-modal-backdrop{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:20px;background:color-mix(in srgb,var(--bg,#000) 55%,transparent)}
.dsq-modal{width:min(760px,100%);max-height:min(80vh,900px);overflow:auto;display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,#fff);color:var(--card-fg,var(--text,#1f2328));box-shadow:var(--shadow-lg,0 12px 40px rgba(0,0,0,.25))}
.dsq-modal-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-modal-head h2{margin:0;font-size:16px}
.dsq-modal-foot{display:flex;justify-content:flex-end}
.dsq-err-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.dsq-err-list details{border:1px solid var(--border,#d0d7de);border-radius:8px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-err-list summary{display:flex;gap:10px;align-items:baseline;padding:8px 10px;cursor:pointer;font-size:13px}
.dsq-err-time{flex:none;font-variant-numeric:tabular-nums;color:var(--muted,#656d76);font-size:12px}
.dsq-err-sum{min-width:0}
.dsq-err-part{padding:0 10px 10px}
.dsq-err-member{font-size:12px;font-weight:600;margin-bottom:4px}
.dsq-err-list pre{margin:0;padding:8px 10px;border-radius:6px;background:var(--bg,#fff);color:var(--text,#1f2328);border:1px solid var(--border,#d0d7de);font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.dsq-gh-setup{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px;border:1px solid color-mix(in srgb,var(--warn,#9a6700) 45%,var(--border,#d0d7de));border-radius:10px;background:var(--warn-subtle,#fff8c5);color:var(--text,#1f2328);font-size:13px}
.dsq-gh-setup p{margin:0;line-height:1.5}
.dsq-gh-setup a{color:var(--accent,#6e56cf)}
.dsq-label-filter{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);font-size:13px;cursor:pointer}
.dsq-label-filter input{margin-top:3px}
.dsq-label-filter>span{display:flex;flex-direction:column;gap:3px}
.dsq-timer{display:flex;align-items:baseline;justify-content:space-between;padding:8px 12px;border-radius:8px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-timer-label{font-size:12px;color:var(--muted,#656d76)}
.dsq-timer-value{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;font-family:${mono}}

.dsq-advanced{border-top:1px solid var(--border,#d0d7de);padding-top:8px}
.dsq-advanced summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--muted,#656d76);padding:4px 0}
.dsq-form{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding-top:8px}
.dsq-wide,.dsq-check{grid-column:1 / -1}
.dsq-eng label.dsq-check{flex-direction:row;align-items:center;gap:8px}

.dsq-wizard{display:flex;flex-direction:column;gap:14px;max-width:980px;width:100%;margin:0 auto}
.dsq-wizard-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-wizard-head h2{margin:0;font-size:18px}
.dsq-steps{display:flex;gap:6px;list-style:none;margin:0;padding:0;flex-wrap:wrap}
.dsq-steps li{flex:1;min-width:140px}
.dsq-step{width:100%;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:9px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--muted,#656d76);font:inherit;font-size:12px;cursor:pointer;text-align:left}
.dsq-step:disabled{cursor:default;opacity:.6}
.dsq-step.is-current{border-color:var(--accent,#6e56cf);color:var(--text,#1f2328);background:color-mix(in srgb,var(--accent,#6e56cf) 10%,var(--bg-accent,#f6f8fa))}
.dsq-step-n{flex:none;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;border:1px solid currentColor}
.dsq-step.is-done .dsq-step-n{background:var(--accent,#6e56cf);border-color:var(--accent,#6e56cf);color:var(--accent-fg,#fff)}
.dsq-step-label em{font-style:normal;color:var(--muted,#656d76)}
.dsq-step-body{padding:16px;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,transparent);color:var(--text,#1f2328)}
.dsq-step-body section{display:flex;flex-direction:column;gap:12px}
.dsq-step-body h3{margin:0;font-size:15px}
.dsq-wizard-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-wizard-foot .dsq-hint{flex:1;text-align:center}

.dsq-providers{display:flex;gap:10px;flex-wrap:wrap}
.dsq-provider{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;border:1px solid var(--border,#d0d7de);min-width:220px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-provider strong{display:block;font-size:13px}
.dsq-provider.is-on{border-color:var(--accent,#6e56cf)}
.dsq-provider.is-off{opacity:.5}

.dsq-picker{display:flex;flex-direction:column;gap:8px}
.dsq-picker-search{display:flex;gap:8px}
.dsq-picker-search>input{flex:1;min-width:0}
.dsq-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 4px 3px 9px;border-radius:999px;font-family:${mono};font-size:12px;background:color-mix(in srgb,var(--accent,#6e56cf) 12%,transparent);color:var(--text,#1f2328)}
.dsq-chip button{display:grid;place-items:center;width:18px;height:18px;border-radius:50%;border:0;background:transparent;color:inherit;cursor:pointer}
.dsq-chip-tag{font-family:inherit;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:var(--accent,#6e56cf)}
.dsq-repo-list{list-style:none;margin:0;padding:0;max-height:300px;overflow:auto;border:1px solid var(--border,#d0d7de);border-radius:10px}
.dsq-repo-list li+li{border-top:1px solid var(--border,#d0d7de)}
.dsq-radio-list{display:flex;flex-direction:column;border:1px solid var(--border,#d0d7de);border-radius:10px;overflow:hidden}
.dsq-radio-list>.dsq-repo-row+.dsq-repo-row{border-top:1px solid var(--border,#d0d7de)}
.dsq-repo-row{width:100%;display:flex;align-items:center;gap:10px;padding:8px 12px;border:0;background:transparent;color:var(--text,#1f2328);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.dsq-repo-row:hover:not(:disabled){background:var(--bg-accent,#f6f8fa)}
.dsq-repo-row.is-on{background:color-mix(in srgb,var(--accent,#6e56cf) 9%,transparent)}
.dsq-repo-row:disabled{cursor:not-allowed;opacity:.55}
.dsq-repo-main{flex:1;min-width:0;display:flex;flex-direction:column}
.dsq-repo-desc{display:block;font-size:11px;color:var(--muted,#656d76);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-repo-note{margin-left:auto;font-size:11px;color:var(--muted,#656d76)}
.dsq-box{flex:none;width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border,#8c959f);display:grid;place-items:center;color:var(--accent-fg,#fff)}
.dsq-box.is-radio{border-radius:50%}
.is-on>.dsq-box,.dsq-repo-row.is-on .dsq-box{background:var(--accent,#6e56cf);border-color:var(--accent,#6e56cf)}

.dsq-summary{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:0;font-size:13px}
.dsq-summary dt{color:var(--muted,#656d76)}
.dsq-summary dd{margin:0;display:flex;gap:6px;flex-wrap:wrap;align-items:center}

.dsq-flow{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0}
.dsq-flow>li{list-style:none}
.dsq-flow-link{display:flex;align-items:center;gap:6px;padding:6px 0 6px 22px;font-size:12px;color:var(--muted,#656d76)}
.dsq-flow-link code{font-size:11px}
.dsq-flow-n{flex:none;width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;font-size:11px;font-weight:700;background:var(--accent,#6e56cf);color:var(--accent-fg,#fff)}
.dsq-persona-head{display:flex;align-items:center;gap:10px}
.dsq-persona-head .dsq-badge,.dsq-persona-head>span:last-child:not(.dsq-eng-title){margin-left:auto}
.dsq-persona.is-future{opacity:.62;border-style:dashed;background:var(--bg-accent,#f6f8fa)}
.dsq-persona.is-future .dsq-flow-n{background:var(--muted,#8c959f)}
.dsq-gate{border-style:dashed;border-color:color-mix(in srgb,var(--warn,#9a6700) 55%,var(--border,#d0d7de));background:color-mix(in srgb,var(--warn,#9a6700) 7%,var(--card,transparent));color:var(--text,#1f2328)}
.dsq-gate-mark{flex:none;width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;background:color-mix(in srgb,var(--warn,#9a6700) 18%,transparent);color:var(--warn,#9a6700)}
.dsq-gate .dsq-persona-head>span:last-child{margin-left:auto}
.dsq-gate.is-bypassed{border-color:var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa)}
.dsq-gate.is-bypassed .dsq-gate-mark{background:var(--bg-accent,#f6f8fa);color:var(--muted,#656d76)}
.dsq-gate-check{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text,#1f2328);cursor:pointer}
.dsq-persona-notes{display:flex;flex-direction:column;gap:4px}
.dsq-note{display:flex;align-items:flex-start;gap:6px;font-size:12px;color:var(--text,#1f2328)}
.dsq-note svg{flex:none;margin-top:2px;color:var(--accent,#6e56cf)}
.dsq-stack{display:flex;flex-direction:column;gap:12px}
.dsq-stack .dsq-eng-title .dsq-flow-n{margin-right:2px}
.dsq-flow-row{list-style:none;margin:0;padding:0;display:flex;align-items:stretch;gap:6px;flex-wrap:wrap}
.dsq-flow-chip{flex:1;min-width:150px;gap:4px;padding:10px}
.dsq-flow-chip.is-future{opacity:.6;border-style:dashed;background:var(--bg-accent,#f6f8fa);justify-content:flex-start}
.dsq-flow-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:-4px}
.dsq-task-count{display:flex;align-items:baseline;gap:6px;margin-top:auto;padding-top:4px}
.dsq-flow-chip .dsq-hint,.dsq-flow-chip .dsq-eng-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-flow-chip>*{min-width:0}
.dsq-task-count strong{font-size:20px;font-variant-numeric:tabular-nums;color:var(--text,#1f2328)}
.dsq-task-count span{font-size:12px;color:var(--muted,#656d76)}
.dsq-line-name{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsq-line-name h2{margin:0;font-size:16px}
.dsq-line-name.is-editing{flex-wrap:nowrap}
.dsq-line-name.is-editing input{flex:0 1 320px;width:320px;min-width:160px;font-size:14px}
.dsq-line-name.is-editing .dsq-err{flex-basis:100%}
.dsq-icon-btn,.dsq-link-btn{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;color:var(--muted,#656d76);cursor:pointer;padding:4px;border-radius:6px;font:inherit;font-size:12px}
.dsq-icon-btn:hover:not(:disabled),.dsq-link-btn:hover:not(:disabled){background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-icon-btn:disabled,.dsq-link-btn:disabled{opacity:.5;cursor:default}
.dsq-spin{animation:dsq-spin 1s linear infinite}
@keyframes dsq-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.dsq-spin{animation:none}}
.dsq-flow-arrow{display:flex;align-items:center;color:var(--muted,#656d76)}
.dsq-more{display:flex;flex-direction:column;gap:14px}
.dsq-more .dsq-head button{display:inline-flex;align-items:center;gap:6px}
.dsq-more-body{display:grid;grid-template-columns:190px minmax(0,1fr);gap:16px;align-items:start}
.dsq-more-nav{display:flex;flex-direction:column;gap:2px;position:sticky;top:8px;padding:6px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--card,transparent)}
.dsq-more-item{display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border:0;border-radius:7px;background:transparent;color:var(--muted,#656d76);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.dsq-more-item:hover{background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-more-item.is-current{background:color-mix(in srgb,var(--accent,#6e56cf) 12%,transparent);color:var(--text,#1f2328);font-weight:600}
.dsq-more-item.is-current svg{color:var(--accent,#6e56cf)}
.dsq-more-main{min-width:0}
.dsq-logs{display:flex;flex-direction:column;gap:10px}
.dsq-logs-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.dsq-logs-head h2{margin:0 0 2px;font-size:16px}
.dsq-logs-head button,.dsq-logs-more button,.dsq-log-foot button{display:inline-flex;align-items:center;gap:6px}
.dsq-logs-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dsq-logs-bar .dsq-select{min-width:160px}
.dsq-seg{display:inline-flex;border:1px solid var(--border,#d0d7de);border-radius:8px;overflow:hidden}
.dsq-seg button{padding:6px 12px;border:0;background:var(--bg-accent,#f6f8fa);color:var(--muted,#656d76);font:inherit;font-size:12px;cursor:pointer}
.dsq-seg button+button{border-left:1px solid var(--border,#d0d7de)}
.dsq-seg button.is-on{background:color-mix(in srgb,var(--accent,#6e56cf) 14%,var(--bg-accent,#f6f8fa));color:var(--text,#1f2328);font-weight:600}
.dsq-logs-search{flex:1;min-width:200px;display:flex;align-items:center;gap:6px;color:var(--muted,#656d76)}
.dsq-logs-search input{flex:1;min-width:0}
.dsq-logs-more{display:flex;justify-content:center;padding-top:4px}
.dsq-log-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;border:1px solid var(--border,#d0d7de);border-radius:10px;overflow:hidden;background:var(--card,transparent)}
.dsq-log+.dsq-log{border-top:1px solid var(--border,#d0d7de)}
.dsq-log>details>summary{display:flex;align-items:center;gap:10px;padding:8px 12px;cursor:pointer;font-size:13px;list-style:none;color:var(--text,#1f2328)}
.dsq-log>details>summary::-webkit-details-marker{display:none}
.dsq-log>details>summary:hover{background:var(--bg-accent,#f6f8fa)}
.dsq-log.is-failed{box-shadow:inset 3px 0 0 var(--danger,#cf222e)}
.dsq-log.is-acted{box-shadow:inset 3px 0 0 var(--ok,#1a7f37)}
.dsq-log-caret{flex:none;color:var(--muted,#656d76);transition:transform .12s}
.dsq-log>details[open] .dsq-log-caret{transform:rotate(90deg)}
.dsq-log-time{flex:none;width:150px;font-variant-numeric:tabular-nums;font-size:12px;color:var(--muted,#656d76)}
.dsq-log-squad{flex:none;max-width:180px;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-log-sum{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-log-dur{flex:none;font-size:12px;color:var(--muted,#656d76);font-variant-numeric:tabular-nums}
.dsq-log-body{display:flex;flex-direction:column;gap:10px;padding:4px 12px 12px 36px;color:var(--text,#1f2328)}
.dsq-log-error{display:flex;flex-direction:column;gap:6px}
.dsq-log-error pre{margin:0;padding:8px 10px;border-radius:6px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);border:1px solid color-mix(in srgb,var(--danger,#cf222e) 40%,var(--border,#d0d7de));font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${mono}}
.dsq-log-member{display:flex;flex-direction:column;gap:4px}
.dsq-log-member-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}
.dsq-log-detail{font-size:12px;color:var(--muted,#656d76);overflow-wrap:anywhere}
.dsq-ev-list{list-style:none;margin:0;padding:0;border-left:2px solid var(--border,#d0d7de);margin-left:4px}
.dsq-ev{display:grid;grid-template-columns:92px 44px minmax(0,1fr) auto;gap:8px;align-items:baseline;padding:3px 0 3px 10px;font-size:12px}
.dsq-ev.is-failed{background:color-mix(in srgb,var(--danger,#cf222e) 7%,transparent)}
.dsq-ev-time,.dsq-ev-ms{white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--muted,#656d76)}
.dsq-ev-ms{text-align:right}
.dsq-ev-method{font-family:${mono};font-size:11px;font-weight:600;color:var(--muted,#656d76);display:inline-flex;align-items:center}
.dsq-ev-main{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;min-width:0}
.dsq-page code.dsq-ev-path{overflow-wrap:anywhere;font-size:11px}
.dsq-log-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-about{display:flex;flex-direction:column;align-items:center;gap:6px;padding:40px 20px;text-align:center;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,transparent);color:var(--text,#1f2328)}
.dsq-about svg{margin-bottom:8px}
.dsq-about h2{margin:0;font-size:20px}
.dsq-about-version{margin:0;font-size:13px;font-variant-numeric:tabular-nums;color:var(--muted,#656d76)}
.dsq-about-desc{margin:8px 0 0;max-width:560px;font-size:13px;line-height:1.55}
.dsq-debug-panel{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);font-size:13px}
.dsq-debug-panel>svg{flex:none;margin-top:2px;color:var(--muted,#656d76)}
.dsq-debug-panel.is-on{border-color:color-mix(in srgb,var(--warn,#9a6700) 55%,var(--border,#d0d7de));background:color-mix(in srgb,var(--warn,#9a6700) 8%,var(--bg-accent,#f6f8fa))}
.dsq-debug-panel.is-on>svg{color:var(--warn,#9a6700)}
.dsq-debug-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;line-height:1.45}
.dsq-debug-panel button{flex:none;display:inline-flex;align-items:center;gap:6px}
.dsq-log-debug{flex:none;font-size:10px;text-transform:uppercase;letter-spacing:.05em;padding:1px 6px;border-radius:999px;color:var(--warn,#9a6700);border:1px solid color-mix(in srgb,var(--warn,#9a6700) 50%,transparent)}
.dsq-debug-flag{background:transparent;cursor:pointer;font:inherit;font-size:10px;padding:3px 8px}
.dsq-dbg-list{list-style:none;margin:0;padding:0;border-left:2px solid color-mix(in srgb,var(--warn,#9a6700) 45%,var(--border,#d0d7de));margin-left:4px}
.dsq-dbg{font-size:12px;padding:3px 0 3px 10px}
.dsq-dbg.is-failed{background:color-mix(in srgb,var(--danger,#cf222e) 7%,transparent)}
.dsq-dbg-decision{display:grid;grid-template-columns:92px auto minmax(0,1fr);gap:8px;align-items:baseline}
.dsq-dbg-main{display:flex;flex-direction:column;gap:2px;min-width:0;overflow-wrap:anywhere}
.dsq-dbg-facts{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.dsq-page .dsq-dbg-facts code{font-size:10px;padding:0 5px}
.dsq-dbg summary{display:grid;grid-template-columns:92px minmax(0,1fr) auto;gap:8px;align-items:baseline;cursor:pointer;list-style:none}
.dsq-dbg summary::-webkit-details-marker{display:none}
.dsq-page code.dsq-dbg-cmd{font-size:11px;overflow-wrap:anywhere;white-space:normal}
.dsq-dbg-body{display:flex;flex-direction:column;gap:4px;padding:6px 0 6px 100px}
.dsq-dbg-label{font-size:11px;font-weight:600;color:var(--muted,#656d76)}
.dsq-dbg-body pre{margin:0;max-height:360px;overflow:auto;padding:8px 10px;border-radius:6px;background:var(--bg,#fff);color:var(--text,#1f2328);border:1px solid var(--border,#d0d7de);font-size:11px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${mono}}
.dsq-about-stack{display:flex;flex-direction:column;gap:12px}
.dsq-update{display:flex;flex-direction:column;gap:8px;padding:14px 16px;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,transparent);color:var(--text,#1f2328);font-size:13px}
.dsq-update-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.dsq-update h3{margin:0 0 2px;font-size:14px}
.dsq-update button{display:inline-flex;align-items:center;gap:6px;flex:none}
.dsq-update-running{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsq-update-ready{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;border-radius:8px;background:color-mix(in srgb,var(--accent,#6e56cf) 9%,var(--bg-accent,#f6f8fa));color:var(--text,#1f2328)}
.dsq-update-log summary{cursor:pointer;font-size:12px;color:var(--muted,#656d76)}
.dsq-update-log pre{margin:6px 0 0;max-height:260px;overflow:auto;padding:8px 10px;border-radius:6px;background:var(--bg,#fff);color:var(--text,#1f2328);border:1px solid var(--border,#d0d7de);font-size:11px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${mono}}
.dsq-steer-list{display:flex;flex-direction:column;border:1px solid var(--border,#d0d7de);border-radius:10px;overflow:hidden;background:var(--card,transparent)}
.dsq-steer+.dsq-steer{border-top:1px solid var(--border,#d0d7de)}
.dsq-steer>summary{display:flex;align-items:center;gap:10px;padding:10px 12px;cursor:pointer;list-style:none;color:var(--text,#1f2328)}
.dsq-steer>summary::-webkit-details-marker{display:none}
.dsq-steer>summary:hover{background:var(--bg-accent,#f6f8fa)}
.dsq-steer-caret{flex:none;color:var(--muted,#656d76);transition:transform .12s}
.dsq-steer[open] .dsq-steer-caret{transform:rotate(90deg)}
.dsq-steer-icon{flex:none;display:inline-flex;color:var(--muted,#656d76)}
.dsq-steer-title{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:13px}
.dsq-steer-state{flex:none;font-size:12px;color:var(--muted,#656d76)}
.dsq-steer-state.is-set{color:var(--accent,#6e56cf);font-weight:600}
.dsq-steer-body{padding:0 12px 12px 36px}
.dsq-steer-body label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted,#656d76)}
.dsq-steer-body textarea{font:inherit;font-size:13px;padding:8px;border-radius:8px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);resize:vertical}
.dsq-update-flag{flex:none;border:1px solid color-mix(in srgb,var(--accent,#6e56cf) 55%,transparent);background:color-mix(in srgb,var(--accent,#6e56cf) 12%,transparent);color:var(--text,#1f2328);border-radius:999px;padding:3px 10px;font:inherit;font-size:11px;font-weight:600;cursor:pointer}
.dsq-update-flag:hover{background:color-mix(in srgb,var(--accent,#6e56cf) 20%,transparent)}
.dsq-more-dot{width:7px;height:7px;border-radius:50%;margin-left:auto;background:var(--accent,#6e56cf)}
.dsq-notify-toggle{display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer;padding-top:6px;border-top:1px solid var(--border,#d0d7de)}
.dsq-notify-toggle input{margin-top:3px}
.dsq-notify-toggle>span{display:flex;flex-direction:column;gap:2px}
.dsq-security{display:flex;flex-direction:column;gap:10px;padding:14px;margin-bottom:8px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-security h3{display:flex;align-items:center;gap:6px}
.dsq-security .dsq-radio-list{background:var(--card,transparent)}
.dsq-security-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:600}
.dsq-repo-desc.dsq-wrap{white-space:normal}
.dsq-flow-chip .dsq-eng-title:has(.dsq-chip-name){flex-wrap:nowrap;align-items:flex-start;white-space:normal}
.dsq-chip-name{min-width:0}
.dsq-limited{display:flex;align-items:baseline;gap:6px}
.dsq-flow-divider{flex:none;align-self:stretch;width:1px;margin:0 6px;background:var(--border,#d0d7de)}
.dsq-flow-sep{display:flex;align-items:center;gap:10px;padding:14px 0;font-size:12px;color:var(--muted,#656d76)}
.dsq-flow-sep::before,.dsq-flow-sep::after{content:"";flex:1;height:1px;background:var(--border,#d0d7de)}
@media (max-width:720px){.dsq-more-body{grid-template-columns:1fr}.dsq-more-nav{flex-direction:row;position:static;overflow-x:auto}.dsq-more-item{width:auto}.dsq-log-time{width:auto}.dsq-log summary{flex-wrap:wrap}.dsq-ev{grid-template-columns:auto 1fr}.dsq-ev-time,.dsq-ev-ms{display:none}.dsq-dbg-decision,.dsq-dbg summary{grid-template-columns:auto 1fr}.dsq-dbg-body{padding-left:0}}
@media (max-width:560px){.dsq-steer-body{padding-left:12px}.dsq-form{grid-template-columns:1fr}.dsq-steps li{min-width:100%}}
`
