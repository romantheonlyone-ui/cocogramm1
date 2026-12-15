'use strict';

/**
 * Каталог подарков Cocogramm.
 * Цены указаны в «монетах» (внутренняя валюта).
 */
const GIFTS = [
  {
    id: 'rose',
    name: 'Роза',
    emoji: '🌹',
    price: 100,
    rarity: 'common',
    description: 'Классика. Маленький, но очень тёплый жест.',
  },
  {
    id: 'heart',
    name: 'Сердце',
    emoji: '💖',
    price: 150,
    rarity: 'common',
    description: 'Сияющее сердце для самого близкого человека.',
  },
  {
    id: 'teddy',
    name: 'Мишка Тедди',
    emoji: '🧸',
    price: 250,
    rarity: 'common',
    description: 'Мягкий друг, которого можно обнимать бесконечно.',
  },
  {
    id: 'cake',
    name: 'Тортик',
    emoji: '🎂',
    price: 300,
    rarity: 'common',
    description: 'Праздник без повода — лучший праздник.',
  },
  {
    id: 'chocolate',
    name: 'Шоколад',
    emoji: '🍫',
    price: 400,
    rarity: 'rare',
    description: 'Сладкий подарок с розовой обёрткой.',
  },
  {
    id: 'bouquet',
    name: 'Букет',
    emoji: '💐',
    price: 500,
    rarity: 'rare',
    description: 'Большой букет нежности и комплиментов.',
  },
  {
    id: 'star',
    name: 'Звёздочка',
    emoji: '🌟',
    price: 700,
    rarity: 'rare',
    description: 'Маленькая звезда, которая будет светить только для вас двоих.',
  },
  {
    id: 'perfume',
    name: 'Духи',
    emoji: '🌸',
    price: 900,
    rarity: 'rare',
    description: 'Аромат розовых лепестков и беззаботности.',
  },
  {
    id: 'ring',
    name: 'Кольцо',
    emoji: '💍',
    price: 1500,
    rarity: 'epic',
    description: 'Для очень важных слов и очень важных людей.',
  },
  {
    id: 'diamond',
    name: 'Алмаз',
    emoji: '💎',
    price: 3000,
    rarity: 'epic',
    description: 'Ослепительный знак внимания.',
  },
  {
    id: 'crown',
    name: 'Корона',
    emoji: '👑',
    price: 5000,
    rarity: 'legendary',
    description: 'Для того, кто царствует в вашем сердце.',
  },
  {
    id: 'rocket',
    name: 'Ракета',
    emoji: '🚀',
    price: 7000,
    rarity: 'legendary',
    description: 'Отправить чувства на орбиту. Максимальная скорость влюблённости.',
  },
];

const RARITIES = {
  common: { label: 'Обычный', color: '#ff8fbc', glow: 'rgba(255,143,188,.45)' },
  rare: { label: 'Редкий', color: '#b388ff', glow: 'rgba(179,136,255,.45)' },
  epic: { label: 'Эпический', color: '#ffb347', glow: 'rgba(255,179,71,.45)' },
  legendary: { label: 'Легендарный', color: '#ff4f9a', glow: 'rgba(255,79,154,.55)' },
};

const GIFT_BY_ID = new Map(GIFTS.map((gift) => [gift.id, gift]));

function getGift(id) {
  return GIFT_BY_ID.get(String(id || '')) || null;
}

function giftPublic(gift) {
  return {
    ...gift,
    rarityLabel: RARITIES[gift.rarity]?.label || '',
    rarityColor: RARITIES[gift.rarity]?.color || '#ff8fbc',
    art: `assets/gifts/${gift.id}.svg`,
  };
}

const GIFTS_PUBLIC = GIFTS.map(giftPublic);

module.exports = { GIFTS, GIFTS_PUBLIC, RARITIES, getGift, giftPublic };
