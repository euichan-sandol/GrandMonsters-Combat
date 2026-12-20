// Original hand-authored pixel parts. Each character is one opaque pixel.
export const GOBLIN_PARTS = {
  "backLeg": {
    "stand": {
      "name": "backLeg.stand",
      "w": 11,
      "h": 13,
      "pivot": [
        5,
        1
      ],
      "rows": [
        ".KKKKKKK...",
        ".KaaaaaaK..",
        ".KaaaaaaK..",
        "KaaaaaaaaK.",
        "KaaaaaaaaK.",
        "KaKKKKKKK..",
        ".KKfffffK..",
        ".KggggggK..",
        ".KffffffK..",
        ".KfffffffK.",
        ".KffffffffK",
        "..KfggggggK",
        "...KKKKKKKK"
      ]
    },
    "step": {
      "name": "backLeg.step",
      "w": 11,
      "h": 13,
      "pivot": [
        6,
        1
      ],
      "rows": [
        ".KKKKKKK...",
        ".KaaaaaaK..",
        ".KaaaaaaK..",
        "KaaaaaaaaK.",
        "KaaaaaaaaK.",
        "KaKKKKKKK..",
        ".KKfffffK..",
        ".KggggggK..",
        ".KffffffK..",
        ".KfffffffK.",
        ".KffffffffK",
        "..KfggggggK",
        "...KKKKKKKK"
      ]
    },
    "lift": {
      "name": "backLeg.lift",
      "w": 11,
      "h": 13,
      "pivot": [
        5,
        3
      ],
      "rows": [
        ".KKKKKKK...",
        ".KaaaaaaK..",
        ".KaaaaaaK..",
        "KaaaaaaaaK.",
        "KaaaaaaaaK.",
        "KaKKKKKKK..",
        ".KKfffffK..",
        ".KggggggK..",
        ".KffffffK..",
        ".KfffffffK.",
        ".KffffffffK",
        "..KfggggggK",
        "...KKKKKKKK"
      ]
    }
  },
  "frontLeg": {
    "stand": {
      "name": "frontLeg.stand",
      "w": 12,
      "h": 13,
      "pivot": [
        6,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KbbbbbbK.",
        "...KbbbbbbK.",
        "..KbbbbbbbbK",
        "..KbbbbbbbbK",
        "..KKKKKKKKK.",
        "..KKfffffK..",
        "...hhhhhhK..",
        "...KfffffK..",
        ".KKfffffK...",
        "KffffffK....",
        "Kgggggg.....",
        "KKKKKKK....."
      ]
    },
    "step": {
      "name": "frontLeg.step",
      "w": 12,
      "h": 13,
      "pivot": [
        5,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KbbbbbbK.",
        "...KbbbbbbK.",
        "..KbbbbbbbbK",
        "..KbbbbbbbbK",
        "..KKKKKKKKK.",
        "..KKfffffK..",
        "...hhhhhhK..",
        "...KfffffK..",
        ".KKfffffK...",
        "KffffffK....",
        "Kgggggg.....",
        "KKKKKKK....."
      ]
    },
    "lift": {
      "name": "frontLeg.lift",
      "w": 12,
      "h": 13,
      "pivot": [
        6,
        3
      ],
      "rows": [
        "...KKKKKKK..",
        "...KbbbbbbK.",
        "...KbbbbbbK.",
        "..KbbbbbbbbK",
        "..KbbbbbbbbK",
        "..KKKKKKKKK.",
        "..KKfffffK..",
        "...hhhhhhK..",
        "...KfffffK..",
        ".KKfffffK...",
        "KffffffK....",
        "Kgggggg.....",
        "KKKKKKK....."
      ]
    }
  },
  "backArm": {
    "down": {
      "name": "backArm.down",
      "w": 9,
      "h": 13,
      "pivot": [
        6,
        2
      ],
      "rows": [
        "...KKKK..",
        "..KbbbK..",
        ".KbbbbbK.",
        ".KbbbbbK.",
        "KbbbbbbbK",
        "KbbbbbbbK",
        "KbbKKKbbK",
        "KKKcccKbK",
        "KdcccccK.",
        "KcddcccK.",
        "KcccccKK.",
        ".KKccKK..",
        "...KK...."
      ]
    },
    "up": {
      "name": "backArm.up",
      "w": 9,
      "h": 13,
      "pivot": [
        4,
        7
      ],
      "rows": [
        "...KKKK..",
        "..KbbbK..",
        ".KbbbbbK.",
        ".KbbbbbK.",
        "KbbbbbbbK",
        "KbbbbbbbK",
        "KbbKKKbbK",
        "KKKcccKbK",
        "KdcccccK.",
        "KcddcccK.",
        "KcccccKK.",
        ".KKccKK..",
        "...KK...."
      ]
    }
  },
  "frontArm": {
    "down": {
      "name": "frontArm.down",
      "w": 11,
      "h": 12,
      "pivot": [
        2,
        2
      ],
      "rows": [
        "KKKKK......",
        "KccccK.....",
        "KcccccK....",
        ".KcccccK...",
        ".KcccccK...",
        ".KccKKKKK..",
        ".KccKddddK.",
        ".KccKeddddK",
        "..KKddeeddK",
        "..KKdddddK.",
        "....KKddKK.",
        "......KK..."
      ]
    },
    "forward": {
      "name": "frontArm.forward",
      "w": 16,
      "h": 9,
      "pivot": [
        2,
        2
      ],
      "rows": [
        "KKKKK...........",
        "KccccKK..KKKKK..",
        ".KcccccKKKddddK.",
        ".KcccccccKdedddK",
        "..KcccccKdddeedK",
        "..KcccccKdddddK.",
        "...KcccccKdddKK.",
        "...KKKccccKKK...",
        "......KKKK......"
      ]
    },
    "up": {
      "name": "frontArm.up",
      "w": 15,
      "h": 14,
      "pivot": [
        2,
        11
      ],
      "rows": [
        "..........KKK..",
        "........KKdddK.",
        "......KKKdedddK",
        ".....KccKddeedK",
        "....KccKdddddK.",
        "...KcccKdddddK.",
        "..KcccccKKdKK..",
        ".KccccccccK....",
        ".KcccccccK.....",
        "KcccccccK......",
        "KcccccccK......",
        ".KcccccK.......",
        ".KcccKK........",
        "..KKK.........."
      ]
    }
  },
  "body": {
    "normal": {
      "name": "body.normal",
      "w": 18,
      "h": 17,
      "pivot": [
        9,
        12
      ],
      "rows": [
        ".....KKKKK........",
        "..KKKfffffKKKK....",
        "..KKKKKKffKKKKK...",
        ".KKggggKffKggggK..",
        ".KKhgggKffKghggKK.",
        "KKghgggKffKghgggK.",
        "KKgghggKffKgghggK.",
        "KKgghggKfKggghggKK",
        "KKggghgKfKgggggKfK",
        "KfKggggKfKgggggKfK",
        "KKKKKKKKKKKKKKKKfK",
        "KKjjjjjKhhhKjjjKK.",
        "KKjjjjjKhihKjjjKK.",
        ".KjjjjjKhhhKjjjK..",
        "..KjjjjKKKKKjKKK..",
        "...KKKKKKKKKKKK...",
        "....KKKKKK........"
      ]
    }
  },
  "head": {
    "normal": {
      "name": "head.normal",
      "w": 36,
      "h": 20,
      "pivot": [
        19,
        17
      ],
      "rows": [
        ".................KKKK...............",
        "..............KKKccccKKKK...........",
        "............KKceeeeeeccccK..........",
        "...........KceedddddddddccKK........",
        "KK.........KeKKKKddddddKKKKcK.....KK",
        "KbKK......KKKhKKKKKddKKKKKKKKK..KKcK",
        ".KbbKKK..KKhhmmmkKhKKhKmmmlKhKKKccK.",
        ".KbKKbbKKKKhKkmkkkKKKKllmlllKKccacK.",
        ".KbKoKKbKfKhKmkkkkKKKKlmllllKKKaacK.",
        ".KbbKooKKKKhhKkkkKhKKhmllllKhKKaccK.",
        "..KbKoooKKfKKhKKKKKfKKKKKKKKKKKacK..",
        "..KbbKoKccKKKKKmKKKKKKKKmKKcccKccK..",
        "...KbKoKcccccKjjKcceeedKjKcccKacK...",
        "....KbKKKccccKjjKcKdddddKKcccKcK....",
        ".....KbbKcccccKKccKKKddKKcccKcK.....",
        "......KbbKccccKKKKcccKKKKcccKK......",
        ".......KKKKccccKKKKKKfKKKKcK........",
        "...........KKcccKKfffffKKKK.........",
        ".............KKccKKKKKKKK...........",
        "...............KKKKK................"
      ]
    },
    "hurt": {
      "name": "head.hurt",
      "w": 36,
      "h": 20,
      "pivot": [
        19,
        17
      ],
      "rows": [
        ".................KKKK...............",
        "..............KKKccccKKKK...........",
        "............KKceeeeeeccccK..........",
        "...........KceedddddddddccKK........",
        "KK.........KeKKKKddddddKKKKcK.....KK",
        "KbKK......KKKhKKKKKddKKKKKKKKK..KKcK",
        ".KbbKKK..KKhhmmmkKhKKhKmmmlKhKKKccK.",
        ".KbKKbbKKKKhKkmkkkKKKKllmlllKKccacK.",
        ".KbKoKKbKfKhKmkkkkKKKKlmllllKKKaacK.",
        ".KbbKooKKKKhhKkkkKhKKhmllllKhKKaccK.",
        "..KbKoooKKfKKhKKKKKfKKKKKKKKKKKacK..",
        "..KbbKoKccKKKKKmKKKKKKKKmKKcccKccK..",
        "...KbKoKcccccKKjKcceeedKKKcccKacK...",
        "....KbKKKcccKKKKKcKdddKKKKcccKcK....",
        ".....KbbKcccccKKccKKKddKKcccKcK.....",
        "......KbbKccccKKKKfffKKKKcccKK......",
        ".......KKKKccccKfnnnnnffKKcK........",
        "...........KKccKffffffnnKKK.........",
        ".............KKcKKKKKKKKK...........",
        "...............KKKKK................"
      ]
    }
  },
  "hammer": {
    "rest": {
      "name": "hammer.rest",
      "w": 15,
      "h": 20,
      "pivot": [
        4,
        14
      ],
      "rows": [
        ".KKKKKKKKKKKK..",
        ".KhhhhhhhhhhKK.",
        "KKhhhhhhhKKKfKK",
        "KgKKKKKKKgfffgK",
        "KggfffffffggfgK",
        ".KggggggggggfgK",
        ".KKKghhhhhhgfgK",
        "....KKKKKggggKK",
        ".....KgiKKKKK..",
        ".....KiK.......",
        ".....KiK.......",
        "....KgfK.......",
        "....Kif........",
        "....KfK........",
        "...KigK........",
        "...KiK.........",
        "...KgK.........",
        "..KggK.........",
        "..KgK..........",
        "...KK.........."
      ]
    },
    "swing": {
      "name": "hammer.swing",
      "w": 17,
      "h": 12,
      "pivot": [
        5,
        6
      ],
      "rows": [
        ".........KKKKKKK.",
        ".........KhhhhhK.",
        ".........KKhhhKKK",
        ".........KKKKKggK",
        ".........KgggffgK",
        ".........KgffgggK",
        ".......KKKggghhgK",
        "....KKKiiKgghgggK",
        "..KKgiiKKKKgggggK",
        "KKgiiKK....KKggKK",
        ".KgKK........KK..",
        ".KK.............."
      ]
    }
  },
  "body_down": {
    "normal": {
      "name": "body_down.normal",
      "w": 37,
      "h": 35,
      "pivot": [
        16,
        22
      ],
      "rows": [
        "....KKK..............................",
        "..KKfffKKK...........................",
        ".KffffffffK..........................",
        "KffffhhhffK..........................",
        "KfhhhfffhffK.........................",
        "KffffffffKfK.........................",
        "KffffffKKaKKK........................",
        "KfffffKaaaaaKK.......................",
        ".KfffKaaaaaaaaK......................",
        "..KKfKKKaaaaaKaK.....................",
        "....KKffKKaKKgKK.....................",
        "...KffffffKgggggKK...................",
        "...KfffffKggggggggKK.................",
        "...KfffffKggggggggggK................",
        "...KfggfKggggKKgggggK................",
        "....KffgKggKKffKgggggK...............",
        "....KffKgKKhffKKKgggggKKK............",
        "....KKfKggKfhKKbKKgggKKccKKK........K",
        "......KKgKKKKjjKbKKgKcccccccK......KK",
        "........KccKKjjKbbKKcccccccccK...KKK.",
        "........KccccKjKbbKKcccKKKcccKKKKbbK.",
        ".......KccccccKKbbbKccKKKKKcKKKKKbbK.",
        "........KccccccKKbbbKKKmmmKKKmmmKKbK.",
        ".........KcccccKKbbbKKKlmlKKKlllKKK..",
        ".........KcccccKKKKbKKKmllKKKlllKKK..",
        "..........KKcccKKdKKKKKKKKKcKKKKKK...",
        "............KKKdddddKKcKKKKKddKKccK..",
        "..............KdddddKcccccKddddKccK..",
        "..............KdddddKccccKddddKccK...",
        ".............KdddddddKKKKKKKKKKKcK...",
        ".............KdddddddKKfKKKKKffKcK...",
        ".............KdddddddKcKfKffffKcK....",
        "..............KdddddKccKffffKKKcK....",
        "..............KdddddKKKKKKKKccKK.....",
        "...............KKKKK.....KKKKK......."
      ]
    }
  }
};
