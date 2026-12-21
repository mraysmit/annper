'use strict';
const { sleep } = require('../browser.cjs');
const { until } = require('../locate.cjs');
const annotations = require('./annotations.cjs');

// The guide only observes the page and annotates its rendered controls. Mouse
// and keyboard input use the same DevTools transport as the other journeys.
class Guide {
  constructor(session, { interactive = session.present } = {}) {
    this.session = session;
    session.guide = this;
    this.number = 0;
    this.fast = !interactive;
  }
  async attach(page, previous) {
    this.page = page;
    const { frameTree } = await page.send('Page.getFrameTree');
    const { executionContextId } = await page.send('Page.createIsolatedWorld', {
      frameId: frameTree.frame.id, worldName: 'AnnperGuide'
    });
    this.world = executionContextId;
    await this.evaluate('globalThis.guide = (' + annotations + ')(' + JSON.stringify({ ...previous, topics:this.topics, topic:this.topic }) + '); true');
    this.point = await this.evaluate('[innerWidth * .55, innerHeight * .45]');
    if (this.fast) await this.command('play');
  }
  async evaluate(expression) {
    const { result, exceptionDetails } = await this.page.send('Runtime.evaluate', {
      expression, contextId: this.world, returnByValue: true
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  command(method, data) {
    return this.evaluate('guide.' + method + '(' + JSON.stringify(data ?? null) + ')');
  }
  async wait(ms) {
    if (this.fast) return;
    let remaining = ms;
    do {
      const state = await this.command('state');
      if (Number.isInteger(state.jump)) throw Object.assign(new Error('Switch topic'), { jump:state.jump });
      if (state.stopped) throw new Error('Control returned to viewer');
      if (!state.paused && remaining <= 0) return;
      const slice = state.paused ? 100 : Math.min(60, remaining / state.speed);
      await sleep(slice);
      if (!state.paused) remaining -= slice * state.speed;
    } while (true);
  }
  async rect(locator, id) {
    return locator.call(id, `function () {
      const el = this.tagName === 'OPTION' ? this.parentElement : this;
      el.scrollIntoView({block:'nearest', inline:'nearest'});
      const r = el.getBoundingClientRect();
      return [r.left,r.top,r.width,r.height];
    }`);
  }
  // A renderer may replace a control between its accessible state change
  // and layout. Re-resolve the locator without repeating the user input.
  async bounds(locator) {
    const result = await until(this.page, 'Visible bounds for ' + locator, async () => {
      const found = await locator.one();
      if (!found.id) return { ok:false, detail:found.problem };
      const box = await this.rect(locator, found.id);
      return { ok:box?.[2] > 0 && box?.[3] > 0, box, detail:'waiting for layout' };
    });
    return result.box;
  }
  async perform(target, instruction, result, { input, option } = {}) {
    const page = this.page;
    const header = (this.topic + 1) + '/' + this.topics.length + ' · ' + this.chapter + ' · Step ' + ++this.number;
    const action = input !== undefined ? 'Type' : option ? 'Choose' : 'Click';
    for (let attempt = 0; ; attempt++) {
      // Move the previous caption clear before hit-testing the next control.
      await this.command('position', await this.bounds(target));
      const at = await target.reachable();
      const box = await this.rect(target, at.id);
      const reduced = await this.command('show', { header, action, instruction, box });
      await this.wait(0);
      const frames = this.fast || reduced ? 1 : 28;
      for (let i = 1; i <= frames; i++) {
        const t = i / frames, move = t*t*(3-2*t);
        await page.send('Input.dispatchMouseEvent', { type:'mouseMoved',
          x:this.point[0]+(at.x-this.point[0])*move, y:this.point[1]+(at.y-this.point[1])*move });
        if (frames > 1) await this.wait(25);
      }
      this.point = [at.x, at.y];
      await this.wait(Math.max(1800, instruction.length*42));
      // Resolve again after the viewer's pause or a redraw. Never click stale coordinates.
      const now = await target.reachable();
      if (Math.abs(at.x-now.x)>2 || Math.abs(at.y-now.y)>2) {
        if (attempt < 2) continue;
        throw new Error('The target kept moving. Stopped before ' + instruction);
      }
      await this.wait(0);
      await this.command('arm', { x:now.x, y:now.y });
      const press = { x: now.x, y: now.y, button: 'left', clickCount: 1 };
      await page.send('Input.dispatchMouseEvent',{...press,type:'mousePressed',buttons:1});
      if (!this.fast) await sleep(310);
      await page.send('Input.dispatchMouseEvent',{...press,type:'mouseReleased',buttons:0});
      if (!await this.command('received')) throw new Error('Click did not reach ' + target);
      break;
    }
    if (option) {
      await page.key('Escape');
      const options = await target.options();
      const wanted = options.find(text => option.test(text));
      if (!wanted) throw new Error('Missing option ' + option);
      const current = await target.call((await target.resolved()).id,
        'function(){return this === document.activeElement ? this.selectedIndex : -1}');
      if (current < 0) throw new Error('Focus left ' + target);
      const change = options.indexOf(wanted) - current;
      for (let i=0; i<Math.abs(change); i++) await page.key(change > 0 ? 'ArrowDown' : 'ArrowUp');
    }
    if (input !== undefined) {
      await this.wait(450);
      await this.command('typing');
      await page.key('Control+a');
      for (const ch of input) {
        await this.wait(95);
        if (!await target.call((await target.resolved()).id, 'function(){return document.activeElement===this}'))
          throw new Error('Stopped because keyboard focus left ' + target);
        await page.key(ch === ' ' ? 'Space' : ch);
      }
      await target.hasValue(input);
      await page.key('Tab');
    }
    await result.verify();
    const highlight = await this.bounds(result.target);
    await this.wait(550);
    await this.command('result', { instruction:result.text, box:highlight, header });
    await this.wait(Math.max(2400,result.text.length*48));
  }
  async finish(error) {
    await this.command('finish',error);
  }
}
module.exports = { Guide };
