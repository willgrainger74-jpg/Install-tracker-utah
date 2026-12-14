# Action Install Tracker — Utah / All Pro + Arizona

One app, two states. It always opens on the location picker (`index.html`):
**Action Utah / All Pro**, **Action Arizona**, **Payroll**.

## Uploading
Upload every file in this folder to the `Install-tracker-utah` repo, replacing what is there.
New files: `config.js`, `clock.js`, `install_clock.html`, `ag-logo.png`, `allpro-logo.png`.

## Where things are
| File | What it is |
|---|---|
| `index.html` | Location picker (first screen, every time) |
| `config.js` | Firebase connection + the list of states. Utah data stays where it always was; Arizona lives under `arizona/` |
| `install_index.html` | Sign-in + installer dashboard (clock in / out button when the clock is on) |
| `install_clock.html` | Time Clock — clock in/out, week view, edit times, add missed time |
| `clock.js` | Hours, overtime and clock-pay math, shared by every page |
| `install_log.html`, `install_recall.html` | Log jobs / recalls with piece rates |
| `install_turnins.html` | Weekly turn-in / pay statement |
| `install_payroll.html` | Office payroll (password), Utah / Arizona switch at the top |
| `install_manager.html` | Manager portal — Time Clock tab, rates, roster, logins, history |
| `rates.js` | Starting piece-rate sheet (each state then keeps its own in Manager → Rates) |

## Time Clock
On for Arizona, off for Utah to start. Change it per state in **Manager → Time Clock**
(on/off, whether clock hours pay, overtime after 40 hrs/week × 1.5).
