// 어종 그림 주소: 새 8종은 assets/fishing-v1, 예전 어종은 쉼터 그림
export const NEW_FISH = ['sardine', 'carp', 'trout', 'puffer', 'jelly', 'golden_koi', 'angler', 'crystal_shrimp'];
export const fishSrc = id => NEW_FISH.includes(id) ? '/fishing/fish_' + id + '.png' : id === 'chest' ? '/fishing/fishing_chest.png' : '/shore-v1/fish_' + id + '.png';
