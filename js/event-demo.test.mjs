import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const demo = require('./event-demo.js');

const PREVIEW = 'boxing-gym-manager-git-cursor-de-2ee628-hoyaj4102-svgs-projects.vercel.app';

test('demo hosts are preview vercel.app names and fail closed otherwise', () => {
  assert.equal(demo.isPreviewDemoHostname(PREVIEW), true);
  assert.equal(demo.isPreviewDemoHostname('branch-name.vercel.app'), true);
  assert.equal(demo.isPreviewDemoHostname('boxing-gym-manager.vercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('remember-gym.vercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('remembergym.com'), false);
  assert.equal(demo.isPreviewDemoHostname('www.remembergym.com'), false);
  assert.equal(demo.isPreviewDemoHostname('vercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('notvercel.app'), false);
  assert.equal(demo.isPreviewDemoHostname('localhost'), false);
  assert.equal(demo.isPreviewDemoHostname(''), false);
  assert.equal(demo.isPreviewDemoHostname('boxing-gym-manager.vercel.app.evil.com'), false);
  assert.equal(demo.isPreviewDemoHost(PREVIEW, 'boxing-gym-manager.vercel.app'), false);
  assert.equal(demo.isPreviewDemoHost('', ''), false);
  assert.equal(demo.isPreviewDemoHost(PREVIEW, PREVIEW), true);
});

function bootCoach(hostname, search) {
  let fetches = 0;
  const elements = {};
  function make(tag) {
    return {
      tag,
      hidden: false,
      disabled: false,
      value: '',
      textContent: '',
      type: '',
      children: [],
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      addEventListener() {},
    };
  }
  const sandbox = {
    document: {
      getElementById(id) {
        if (!elements[id]) {
          const el = make(id);
          if (id === 'eventsApp' || id === 'eventsGate' || id === 'eventsDemoBanner' || id === 'registrationPanel') {
            el.hidden = true;
          }
          elements[id] = el;
        }
        return elements[id];
      },
      createElement: make,
      head: {
        appendChild() {
          throw new Error('demo loaded an extra script');
        },
      },
    },
    location: { hostname, search },
    fetch() {
      fetches += 1;
      throw new Error('demo called fetch');
    },
    console,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(`${readFileSync('js/event-demo.js', 'utf8')}\n${readFileSync('events/events.js', 'utf8')}`, sandbox);
  return { elements, fetches };
}

test('the coach preview fills a fake form and does not call the network', () => {
  const preview = bootCoach(PREVIEW, '?demo=1');
  assert.equal(preview.fetches, 0);
  assert.equal(preview.elements.eventsDemoBanner.hidden, false);
  assert.equal(preview.elements.eventTitle.value, '예시 행사');
  assert.equal(preview.elements.eventAccount.value, '예시은행 000-0000-0000 (예시)');
  assert.equal(preview.elements.eventSave.disabled, true);
  assert.equal(preview.elements.eventReset.disabled, true);
  assert.equal(preview.elements.exportCsv.disabled, true);
  const buttons = preview.elements.eventList.children.filter((child) => child.tag === 'button');
  assert.equal(buttons.length, 2);
  assert.equal(buttons.every((button) => button.disabled), true);
  const confirm = preview.elements.registrationRows.children[0].children.find((cell) => cell.children && cell.children[0] && cell.children[0].textContent === '확인');
  assert.equal(confirm.children[0].disabled, true);

  const production = bootCoach('boxing-gym-manager.vercel.app', '?demo=1');
  assert.equal(production.fetches, 0);
  assert.equal(production.elements.eventsDisabled.hidden, false);
  assert.equal(production.elements.eventsApp.hidden, true);
  assert.equal(production.elements.eventSave, undefined);
});

test('demo is requested only by the exact demo=1 flag on a preview host', () => {
  assert.equal(demo.allows(PREVIEW, '?demo=1'), true);
  assert.equal(demo.allows(PREVIEW, '?demo=1&done=1'), true);
  assert.equal(demo.allows(PREVIEW, '?done=1'), false);
  assert.equal(demo.allows(PREVIEW, '?demo=true'), false);
  assert.equal(demo.allows('boxing-gym-manager.vercel.app', '?demo=1'), false);
  assert.equal(demo.allows('remembergym.com', '?demo=1'), false);
  assert.equal(demo.queryFlag('?demo=1&done=1', 'done'), '1');
});
