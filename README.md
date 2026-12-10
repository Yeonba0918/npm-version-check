# 업데이트 전후 보안 점검기

같은 npm 패키지의 두 버전을 골라 OSV 공개 보안 공지를 비교하는 응용프로그래밍 과제입니다.

- [웹앱 실행](https://yeonba0918.github.io/npm-version-check/)
- [수업 예시 실행](https://yeonba0918.github.io/npm-version-check/#example)
- [과제 제출용 소스 ZIP 다운로드](https://yeonba0918.github.io/npm-version-check/version-check-source.zip)

## 실행 방법

웹앱에서 패키지와 두 버전을 선택하고 **비교하기**를 누릅니다. 결과 카드에서 현재 버전에만 조회된 공지, 두 버전의 공통 공지, 예정 버전에만 조회된 공지를 확인할 수 있습니다.

소스 ZIP을 내려받아 압축을 풀고 브라우저에서 `index.html`을 열어도 됩니다. 실시간 비교에는 인터넷 연결이 필요합니다. 수업 예시는 오프라인에서도 실행됩니다.

## 구성

- `index.html`, `styles.css` — 비교 화면과 반응형 디자인
- `app.js` — 입력, 검색, 필터, 오류 처리와 수업 예시
- `compare.js` — OSV 조회 및 두 버전의 공지 ID 비교
- `data.js` — npm 등록 버전 목록과 초기 조회 데이터

데이터 출처는 [OSV](https://google.github.io/osv.dev/post-v1-query/)와 [npm](https://www.npmjs.com/)입니다.
