// Complete a requested cutscene/matrix visit, then enter the current room.
import { roomTransitionState, TRANSITION_REQUESTS } from '../state/room-transition.mjs';
import { actorRecordState } from '../state/actor-records.mjs';
import { tasksOf } from '../script/task-api.mjs';
import { playCutscene } from '../cutscene/cutscene-scene.mjs';
import { playMatrix } from '../matrix/matrix-scene.mjs';
import { sceneRuntime } from '../system/scene-runtime.mjs';
import { setUpGameScreen } from './game-screen.mjs';
import { enterRoomSequence, forceBlank } from './room-entry.mjs';
import { waitForCounterWord } from '../system/frame-wait.mjs';
// 80:CC4B: compose the live scenes and room directly. request.taken reports whether a
// request was taken; the main caller restarts its pass after a transition.
export function* sceneRequestSequence(h, events, request = {}) {
  const { mem, wram } = sceneRuntime(h),
    state = roomTransitionState(wram);
  request.taken = state.request !== TRANSITION_REQUESTS.none;
  if (!request.taken) return;
  if (state.request !== TRANSITION_REQUESTS.roomOnly) {
    yield () => forceBlank(wram);
    yield* waitForCounterWord(h, events);
    // The scene takes the request, read again after the wait, and its argument.
    let scene, argument;
    yield () => {
      scene = state.request;
      argument = state.argument;
    };
    if (scene !== TRANSITION_REQUESTS.matrix) yield* playCutscene(h, events, scene, argument);
    else {
      yield* playMatrix(h, events);
      yield () => {
        const record = state.deckerRecord;
        // A long store indexed by X: a record near FFFF reaches into bank 7F.
        actorRecordState(mem.wram, record).count = state.deckerHealth;
      };
    }
    yield () => setUpGameScreen(sceneRuntime(h), tasksOf(h.a));
  }
  let room;
  yield () => {
    state.request = TRANSITION_REQUESTS.none;
    room = state.room;
  };
  yield* enterRoomSequence(h, events, room);
}
