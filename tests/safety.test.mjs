import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
after(() => server.close())

test('confirmation displays the action arguments, escaping user-provided text', async () => {
  const { AgentPanel } = await server.ssrLoadModule('/src/shell/AgentPanel.tsx')
  const html = renderToStaticMarkup(createElement(AgentPanel, {
    ui: { agent: { name: 'Ops', tone: 'concise', confirmLevel: 'low' }, theme: { motion: 'reduced' } },
    messages: [{
      role: 'agent',
      text: 'Draft ready',
      pending: { kind: 'tool', tool: 'send_email', args: { to: 'alice@example.com', title: '<hello>', body: '' } },
    }],
    busy: false,
    audit: [],
    memories: [],
    canUndo: false,
  }))
  assert.match(html, /alice@example\.com/)
  assert.match(html, /&lt;hello&gt;/)
  assert.match(html, /\(empty\)/)
})

test('tier 3 cannot be executed through the confirmation path', async () => {
  const { runTool } = await server.ssrLoadModule('/src/agent/runtime.ts')
  const { registry } = await server.ssrLoadModule('/src/tools/browser.ts')
  const original = registry.factory_reset.run
  let executed = false
  registry.factory_reset.run = async () => {
    executed = true
    return { ok: true, summary: 'unexpected' }
  }
  try {
    const result = await runTool('factory_reset', {}, {})
    assert.equal(result.ok, false)
    assert.equal(executed, false)
  } finally {
    registry.factory_reset.run = original
  }
})
