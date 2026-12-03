// 부위별 옷 종류 후보: [한국어 이름, CLIP 영어 설명]
// text_emb.json 은 이 목록으로 미리 계산해 둔 글 임베딩입니다 (tools/make_emb.mjs).
export const TYPES = {
  hat: [
    ["야구모자", "a baseball cap"],
    ["털모자(비니)", "a knitted beanie hat"],
    ["챙 넓은 모자", "a wide brim sun hat"],
    ["벙거지 모자", "a bucket hat"],
    ["중절모", "a fedora hat"],
  ],
  upper: [
    ["패딩 점퍼", "a puffy padded winter jacket"],
    ["긴 코트", "a long wool overcoat"],
    ["지퍼 점퍼", "a zip-up jacket"],
    ["등산 재킷", "an outdoor hiking windbreaker jacket"],
    ["조끼", "a vest"],
    ["니트 스웨터", "a knit sweater"],
    ["카디건", "a cardigan"],
    ["셔츠", "a collared button shirt"],
    ["티셔츠", "a t-shirt"],
    ["원피스", "a one-piece dress"],
  ],
  lower: [
    ["정장 바지", "dress slacks trousers"],
    ["청바지", "blue denim jeans"],
    ["등산 바지", "outdoor hiking pants"],
    ["트레이닝 바지", "jogging sweatpants"],
    ["치마", "a skirt"],
  ],
  shoes: [
    ["운동화", "sneakers"],
    ["구두", "leather dress shoes"],
    ["등산화", "hiking boots"],
    ["털부츠", "winter boots"],
    ["슬리퍼", "slippers"],
    ["효도화(편한 단화)", "comfortable walking shoes for seniors"],
  ],
  bag: [
    ["크로스백", "a small crossbody bag"],
    ["배낭", "a backpack"],
    ["손가방", "a handbag"],
    ["장바구니", "a shopping tote bag"],
  ],
  scarf: [
    ["목도리", "a scarf"],
  ],
};
// 신발은 영역이 작아 발 주변을 넓게 잘라 '발에 신은 모습' 문장과 비교 (시연 사진 실험에서 가장 안정적)
export const TEMPLATE = (s, part) => (part === "shoes" ? `a photo of a person's feet wearing ${s}` : `a photo of ${s}`);
