// buildings.json의 한국어 시설 종류와 viewer.json의 elFacilities 번역 키.
const keys = { "원정 본부": "headquarters", "원정 사령탑": "commandTower", "연구시설": "research", "무기고": "arsenal", "군사기지": "base", "군사요새": "fortress", "영원의 도시": "city" };

// "원정 사령탑 1-2"처럼 종류 뒤에 번호가 붙은 이름에서 종류만 번역한다. 모르는 종류는 원래 이름을 그대로 쓴다.
export function facilityName(t, name) {
    const [, type, number] = name.match(/^(.*?)\s*([\d-]*)$/);
    return keys[type] ? `${t("elFacilities." + keys[type])} ${number}`.trim() : name;
}
