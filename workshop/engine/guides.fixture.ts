import type {Level, Spec} from './types'

// A 0.75 m probe moves on one horizontal axis at 1 m intervals.
function probe(axis: 'x' | 'z', station: number): Spec {
  return {
    id: 'probe-' + axis, tags: ['probe'], prefab: 'box@1', size: [.75, .5, .75],
    position: axis === 'x' ? [station, .25, 0] : [0, .25, station],
    physics: {type: 'kinematic', translations: [axis === 'x', false, axis === 'z']},
    behaviors: [{type: 'drag', plane: 'XZ', rail: [-2, 2, 1]}]
  }
}

function fixture(id: string, objects: Spec[]): Level {
  return {
    schemaVersion: 1, id, revision: 1, seed: 42,
    scene: {template: 'studio@1', gravity: [0, -9.81, 0], camera: 'orthographic'},
    objects, zones: [{id: 'sensor', shape: 'box', center: [0, .25, 0], size: [2, 1, 2]}],
    winCondition: {type: 'hold', seconds: .5, child: {type: 'all', children: [
      {type: 'targetsValid', tag: 'probe', requirePresent: true},
      {type: 'allReleased', tag: 'probe'},
      {type: 'countInZone', tag: 'probe', zone: 'sensor', op: '==', value: 0}
    ]}},
    onWin: [{type: 'showSuccess'}]
  }
}

export function lanes(): Level {
  return fixture('guides', [probe('x', -1), probe('z', 0)])
}

export function sensorProbe(): Level {
  return fixture('sensor-probe', [probe('z', 0)])
}
