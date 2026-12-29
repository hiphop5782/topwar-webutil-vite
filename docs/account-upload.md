# 관리자 계정 업로드

- 업로드: `/ko/account/upload/` (구글 로그인 + 관리자 등록 필요)
- 공유 링크: `/ko/account/viewer/?id=<문서 ID>` (링크를 아는 사람만)

## 저장 위치

| 문서 | 내용 | 읽기 | 쓰기 |
|---|---|---|---|
| `admins/{uid}` | 관리자 표시(내용은 비어 있어도 됨) | 본인 문서만 | 콘솔에서만 |
| `accountListings/{id}` | 제목·판매 상태·설명 | ID를 알면 누구나, 목록은 관리자만 | 관리자만 |
| `accountListings/{id}/data/report` | 정리한 계정 정보(JSON 문자열) | ID를 알면 누구나 | 관리자만 |

수집기 원본은 저장하지 않는다. UID·길드·생일은 빼고, 닉네임·서버는 가린 값, 전투력은 0.1M 단위로 반올림한 값만 저장한다.

## Firestore 규칙

Firestore는 일치하는 규칙 중 **하나라도** 허용하면 통과시킨다. 따라서 모든 문서를 여는 규칙(`match /{document=**}`)이 남아 있으면 아래 규칙을 추가해도 보호되지 않는다. 기존 전체 허용 규칙에서 `accountListings`와 `admins`를 반드시 제외한다.

이 저장소에는 운영 규칙 파일이 없다. 콘솔의 규칙 전체를 아래 내용으로 덮어쓰지 말고, 기존 규칙에 합친다.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAccountAdmin() {
      return request.auth != null && exists(/databases/$(database)/documents/admins/$(request.auth.uid));
    }
    match /admins/{uid} {
      allow get: if request.auth != null && request.auth.uid == uid;
    }
    match /accountListings/{id} {
      allow get: if true;
      allow list, create, update, delete: if isAccountAdmin();
      match /data/{part} {
        allow get: if true;
        allow list, create, update, delete: if isAccountAdmin();
      }
    }

    // 기존 전체 허용 규칙이 있다면 이렇게 두 컬렉션을 제외한다. 허용 조건은 기존 것을 유지한다.
    // match /{collection}/{document=**} {
    //   allow read, write: if !(collection in ['accountListings', 'admins']) && (기존 조건);
    // }
  }
}
```

## 처음 한 번 할 일

1. Firebase 콘솔 → Authentication → 시작하기 → 로그인 제공업체에서 Google 사용 설정.
2. Authentication → 설정 → 승인된 도메인에 `topwar.sysout.co.kr` 추가.
3. Firestore Database → 규칙에 위 규칙을 합쳐 게시. **관리자 등록보다 먼저 한다.**
4. 업로드 페이지에서 구글로 로그인하면 사용자 번호가 나온다. Firestore Database → 데이터에서 `admins` 컬렉션에 그 번호를 문서 ID로 하는 문서를 만든다.
5. 업로드 페이지를 새로고침한다.
