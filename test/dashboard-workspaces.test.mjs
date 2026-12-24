import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'

import { createWorkspaceProvider } from '../lib/dashboard/workspaces.js'

function ctxWith(services) {
  return {
    get(name) {
      if (name in services) return services[name]
      throw new Error('unknown service ' + name)
    },
  }
}

/** Host-native absolute paths: the registry only ever lists paths from this machine. */
function rootPath() {
  return path.parse(path.resolve(path.sep)).root
}

function registry0_4(workspaces, directories) {
  const calls = []
  return {
    calls,
    registry: {
      list: () => workspaces,
      environments: {
        mainDirectory(id) {
          calls.push(id)
          if (!(id in directories)) throw new Error('unknown workspace environment ' + id)
          return directories[id]
        },
      },
    },
  }
}

test('registry workspace ids resolve the default environment main directory', () => {
  // `name` comes from path.basename(), so the fixtures must use the host's own
  // separators: a Windows drive root ('C:/') derives 'C:' on POSIX, where it is an
  // ordinary directory name, and only the empty basename may fall back to the path.
  const root = rootPath()
  const project = path.join(root, 'work', 'project')
  const other = path.join(root, 'other', 'service')
  const { registry, calls } = registry0_4(
    [
      { id: 'w1', title: 'Project', defaultEnvironmentId: 'env-a' },
      { id: 'w2', title: 'Root', defaultEnvironmentId: 'env-root' },
      { id: 'w3', title: 'Trailing', defaultEnvironmentId: 'env-b' },
      { id: 'w4', title: 'Other', defaultEnvironmentId: 'env-other' },
    ],
    {
      'env-a': project,
      'env-root': root,
      'env-b': project + path.sep,
      'env-other': other,
    },
  )
  const provider = createWorkspaceProvider({ ctx: ctxWith({ workspaceRegistry: registry }) })
  const listed = provider.list()
  assert.equal(listed.source, 'workspace-registry')
  assert.deepEqual(calls, ['env-a', 'env-root', 'env-b', 'env-other'])
  assert.deepEqual(listed.items, [
    { id: 'w1', title: 'Project', path: project, name: 'project' },
    // A filesystem root has no basename, so it displays itself.
    { id: 'w2', title: 'Root', path: root, name: root },
    // A trailing separator does not change the derived name.
    { id: 'w3', title: 'Trailing', path: project + path.sep, name: 'project' },
    { id: 'w4', title: 'Other', path: other, name: 'service' },
  ])
})

test('old workspace.path-only records are not treated as valid 0.4 workspaces', () => {
  const project = path.join(rootPath(), 'old', 'project')
  const { registry } = registry0_4([{ id: 'w1', title: 'Old', path: project }], {})
  const provider = createWorkspaceProvider({ ctx: ctxWith({ workspaceRegistry: registry }) })
  const listed = provider.list()
  assert.equal(listed.source, 'error')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /defaultEnvironmentId/)
})

test('a missing environments object degrades to error without items', () => {
  const provider = createWorkspaceProvider({
    ctx: ctxWith({
      workspaceRegistry: { list: () => [{ id: 'w1', title: 'Project', defaultEnvironmentId: 'env-a' }] },
    }),
  })
  const listed = provider.list()
  assert.equal(listed.source, 'error')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /environments\.mainDirectory/)
})

test('a missing environments.mainDirectory degrades to error without items', () => {
  const provider = createWorkspaceProvider({
    ctx: ctxWith({
      workspaceRegistry: {
        list: () => [{ id: 'w1', title: 'Project', defaultEnvironmentId: 'env-a' }],
        environments: {},
      },
    }),
  })
  const listed = provider.list()
  assert.equal(listed.source, 'error')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /environments\.mainDirectory/)
})

test('a throwing environments.mainDirectory degrades to error without items', () => {
  const provider = createWorkspaceProvider({
    ctx: ctxWith({
      workspaceRegistry: {
        list: () => [{ id: 'w1', title: 'Project', defaultEnvironmentId: 'env-broken' }],
        environments: {
          mainDirectory() {
            throw new Error('environment main directory unavailable')
          },
        },
      },
    }),
  })
  const listed = provider.list()
  assert.equal(listed.source, 'error')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /environment main directory unavailable/)
})

test('an unknown defaultEnvironmentId degrades to error without inventing an item', () => {
  const { registry } = registry0_4([{ id: 'w1', title: 'Missing', defaultEnvironmentId: 'env-gone' }], {})
  const provider = createWorkspaceProvider({ ctx: ctxWith({ workspaceRegistry: registry }) })
  const listed = provider.list()
  assert.equal(listed.source, 'error')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /unknown workspace environment env-gone/)
})

test('an environment without a main directory degrades to error without inventing an item', () => {
  const { registry } = registry0_4([{ id: 'w1', title: 'NoDirectory', defaultEnvironmentId: 'env-empty' }], { 'env-empty': '' })
  const provider = createWorkspaceProvider({ ctx: ctxWith({ workspaceRegistry: registry }) })
  const listed = provider.list()
  assert.equal(listed.source, 'error')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /env-empty/)
})

test('a missing registry degrades to unavailable instead of throwing', () => {
  const provider = createWorkspaceProvider({ ctx: { get: () => undefined } })
  const listed = provider.list()
  assert.equal(listed.source, 'unavailable')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /Workspace registry/)
})

test('a throwing registry read degrades to error and never invents items', () => {
  const provider = createWorkspaceProvider({
    ctx: ctxWith({
      workspaceRegistry: {
        list: () => {
          throw new Error('registry unavailable')
        },
        environments: {
          mainDirectory: () => {
            throw new Error('registry list should have been called first')
          },
        },
      },
    }),
  })
  const listed = provider.list()
  assert.equal(listed.source, 'error')
  assert.deepEqual(listed.items, [])
  assert.match(listed.message, /registry unavailable/)
})

test('find only resolves ids that the registry lists', () => {
  const project = path.join(rootPath(), 'p')
  const { registry } = registry0_4(
    [{ id: 'w1', title: 'P', defaultEnvironmentId: 'env-a' }],
    { 'env-a': project },
  )
  const provider = createWorkspaceProvider({ ctx: ctxWith({ workspaceRegistry: registry }) })
  assert.equal(provider.find('w1').name, 'p')
  assert.equal(provider.find(project), undefined)
  assert.equal(provider.find('w-unknown'), undefined)
  assert.equal(provider.find(''), undefined)
  assert.equal(provider.find(undefined), undefined)
})
