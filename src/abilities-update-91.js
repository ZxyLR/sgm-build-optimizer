/* SGM 9.1 patch-note summaries, separate from client strings. */
((root) => {
  'use strict';
  const data = {
    "version": "9.1",
    "levels": {
      "pAssist": [
        [
          [
            5
          ],
          [
            7
          ],
          [
            10
          ]
        ],
        [
          [
            5
          ],
          [
            7
          ],
          [
            10
          ]
        ]
      ],
      "jBreaker": [
        [
          [
            15,
            10
          ],
          [
            10,
            15
          ],
          [
            5,
            20
          ]
        ],
        [
          [
            5
          ],
          [
            7
          ],
          [
            10
          ]
        ]
      ],
      "nDepart": [
        [
          [
            4
          ],
          [
            5
          ],
          [
            6
          ]
        ],
        [
          [
            20
          ],
          [
            25
          ],
          [
            30
          ]
        ]
      ],
      "sImage": [
        [
          [
            1
          ],
          [
            1.5
          ],
          [
            2
          ]
        ],
        [
          [
            10
          ],
          [
            7
          ],
          [
            5
          ]
        ]
      ],
      "dCatch": [
        [
          [
            5
          ],
          [
            6
          ],
          [
            7
          ]
        ],
        [
          [
            3
          ],
          [
            2
          ],
          [
            1
          ]
        ]
      ]
    },
    "text": {
      "zh": {
        "pAssist": [
          "机械猫女存活时，当前上场斗士的疾冲攻击命中后获得 10 秒天赐祝福；到期时回复 {0}% 血量。",
          "机械猫女疾冲时获得 {0} 秒狂怒。她同时拥有狂怒和天赐祝福时，疾冲攻击不可格挡，并获得 10 秒死亡之眼。"
        ],
        "jBreaker": [
          "每达到 {0} 次连击，将对手的全部增益转给自己。双重灵自身每有一个增益，造成 {1}% 额外伤害。",
          "变形或使用特别招式时，随机获得一个持续 {0} 秒的增益，并刷新自身所有增益的持续时间。"
        ],
        "nDepart": [
          "连击数为奇数时使用特别招式，增加 10% 绝招条并获得 {0} 秒无敌。",
          "每装备一个特别招式，绝招伤害提高 {0}%。使用三级绝招时，复活所有已倒下的队友，各恢复 25% 血量。"
        ],
        "sImage": [
          "每秒回复 {0}% 血量。血量百分比低于对手时，获得永久免疫，并额外每秒回复 1% 血量。",
          "面对同一名对手时，每 {0} 秒增加 10% 绝招条，获得 3 层精准和 1 层屏障。"
        ],
        "dCatch": [
          "特别招式命中有 50% 概率让对手晕眩，换人攻击命中则为 100%，持续 {0} 秒。对晕眩中的对手增加 50% 暴击伤害。",
          "面对晕眩中的对手时获得永久精准；在相同条件下每 {0} 秒，所有队友各增加 5% 绝招条并回复 5% 血量。"
        ]
      },
      "en": {
        "pAssist": [
          "While Robo-Fortune is alive, a landed dash attack gives the active fighter 10 seconds of Blessing. Its expiration heals {0}% health.",
          "Robo-Fortune gets Enrage for {0} seconds whenever she dashes. With both Enrage and Blessing active, her dash attacks cannot be blocked and give her 10 seconds of Deadeye."
        ],
        "jBreaker": [
          "Each set of {0} combo hits transfers every opposing buff to Double. Each buff on Double adds {1}% damage.",
          "Transmutation or a special move gives Double a random buff lasting {0} seconds and resets the duration of her current buffs."
        ],
        "nDepart": [
          "Use a special move at an odd combo count to get 10% Blockbuster meter and {0} seconds of Invincible.",
          "Each equipped special move adds {0}% to her Blockbuster damage. Using a tier-3 Blockbuster brings back all fallen teammates at 25% health."
        ],
        "sImage": [
          "Heal {0}% health each second. When below the opponent in health percentage, also get permanent Immunity and heal another 1% each second.",
          "Against the same opponent, get 10% Blockbuster meter, three Precision stacks and one Barrier stack every {0} seconds."
        ],
        "dCatch": [
          "On hit, a special move has a 50% chance to Stun and a tag-in attack has a 100% chance. The Stun lasts {0} seconds. Get +50% Critical Damage against stunned opponents.",
          "Gain permanent Precision while facing a stunned opponent. Under that same condition, every {0} seconds all teammates each get 5% Blockbuster meter and recover 5% health."
        ]
      }
    },
    "bigBand": {
      "zh": "9.1 中，死亡之眼能压制大乐团疾冲时自带的霸体。此次改动未将护甲增益加入死亡之眼的无视范围。",
      "en": "In 9.1, Deadeye can suppress the Unflinching that Big Band gets while dashing. The change does not extend Deadeye to the Armor buff."
    }
  };
  function view(lang) {
    const language = lang === 'zh' ? 'zh' : 'en';
    return {
      version: data.version,
      language,
      bigBand: data.bigBand[language],
      signature(id, level) {
        const text = data.text[language];
        if (!Object.hasOwn(text, id) || !Number.isInteger(level) || level < 1 || level > 3) return null;
        return text[id].map((template, i) => [template, data.levels[id][i][level-1]]);
      },
    };
  }
  if (typeof module !== 'undefined') module.exports = {view};
  else root.SGM_ABILITIES_UPDATE_91 = {view};
})(globalThis);
