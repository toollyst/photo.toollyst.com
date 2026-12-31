---
paths:
  - 'packages/doc/**'
  - 'packages/editor/src/entities/photo/**'
---

# 사진의 문서와 편집

- **편집은 순수 함수입니다**(`packages/doc`). 사진에 한 일은 문서 `PhotoDocument { steps, groups, selection }`이고, 고치는 일은 모두 `(문서, 입력) → Edit { label, steps, groups?, selection, key?, live?, result }`입니다(`insertStep`, `addBoard`, `addLayer`, `moveStep`, `duplicate` …, 할 일이 없으면 `null`). 인자를 바꾸지 않습니다. 스토어(`entities/photo`)는 `edit(photoId, (photo, others) => …)`로 받아 정리(`settle`: canvas → layer → export 순서, 판의 단계 먼저, 빈 그룹 제거, 선택 확인)하고 Undo에 기록하고 다시 계산합니다. `key`가 같은 편집은 Undo 하나로 합쳐지고, `live`는 슬라이더처럼 계속 바뀌는 값(미리보기 후 원본 크기 계산)입니다.
  - 새 편집은 `doc`에 함수와 Vitest 테스트(`packages/doc/test`)를 먼저 만들고, 스토어나 기능은 그것을 `edit`으로 커밋합니다. 스토어나 UI 코드에 단계 배열을 직접 고치는 로직을 쓰지 않습니다. 나중의 AI 도구(document provider)가 같은 함수를 부릅니다.
  - 창이 먼저 해야 하는 편집(paper.js로 윤곽 합치기, 글꼴의 글자, 워커가 그리는 굽기·영역)은 `doc`의 flow(`flows.ts`: `combineFlow`·`toPathFlow`·`bakeFlow`·`maskFlow`·`fillFlow`·`eraseFlow`·`copyFlow`, `path-ops.ts`: `outlineStrokeFlow`·`offsetFlow`·`simplifyFlow`·`smoothFlow`·`pathfinderFlow`)가 한 번 씁니다: 문서를 읽고 창의 포트(`PhotoPorts`: `frame`, `combine`, `paper`(paper.js 자체), `outlineText`, `bake`, `maskAsset`, `pixels`(문서 한 벌을 사진과 따로 작은 사본으로 그려 잴 바이트))에 물은 뒤, 그때의 문서로 만들 순수 편집(`Prepared.make`)과 편집이 안 되면 놓을 에셋을 돌려주거나 문제(`FlowProblem`)를 말합니다. 에디터는 `entities/photo`의 `photoPorts(photoId)`(포트를 한 번 구현: CDN의 paper.js, 계산된 사진 위의 워커)와 `commitFlow`로, 에이전트 도구는 같은 포트(`WindowPorts.ports`)로 씁니다. 그림을 봐야 아는 선택(점으로 고른 물체, 한 사람, 찍은 색)은 `pick.ts`의 `pickFlow`가 포트 `answer`에 묻고 적습니다. 그런 편집을 새로 만들면 flow 하나를 더하고 둘이 그것을 부릅니다. 기다리는 동안 읽은 레이어가 바뀌면 아무것도 만들지 않도록 `make`를 `flow-reads.ts`의 `guarded`로 감쌉니다(RT-133: 에이전트에게는 "changed while it was being worked out", 화면에는 "The layers changed meanwhile"). 선택 영역을 쓰는 flow는 `areaReads`(선택과 그 모양이 본 것: 레이어 하나, 고를 때의 그림. 지금 보이는 그림은 아님), 굽기는 `planReads`(굽기 계획), 모델·워커가 그림에서 찾은 것(얼굴, 정렬, Auto)은 그 그림을 이루는 단계를 `also`로 읽습니다.
  - 문서를 읽는 함수(`stepRows`, `groupSpan`, `stepZone`, `selectedBoard`, `isStepOn` …)와 워커에 보낼 작업(`jobsOf`)도 `doc`에 있고, `entities/photo`가 다시 내보냅니다. 결과(프레임, 출력 파일)를 읽는 것(`nodeOf`, `inputAt`, `outputOf`)만 `entities/photo`에 남습니다.

- `@photo/doc`는 `@photo/engine`과 `@photo/engine-tools`만 import합니다. 스토어, React, 렌더 워커, MCP를 모릅니다. 외부에는 `index.ts`로만 노출합니다(예외: 아무것도 import하지 않는 파일 이름 자르기 `./file-name`: 사이트 페이지가 등록하는 에디터의 플랫폼이 쓰므로 엔진 전체가 실리지 않게, RT-182).
