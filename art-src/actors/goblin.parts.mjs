// Original hand-authored pixel parts. Each character is one opaque pixel.
export const GOBLIN_PARTS = {
  "backLeg": {
    "stand": {
      "name": "backLeg.stand",
      "w": 12,
      "h": 11,
      "pivot": [
        5,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KcccccK..",
        "..KcccccccK.",
        "..KcdddddcK.",
        "..KKKKKKKKK.",
        "..iiiiiiiK..",
        "..iiiiiiiK..",
        ".KKgggggggK.",
        "KghhhhhhhggK",
        "KggggggggggK",
        ".KKKKKKKKKKK"
      ]
    },
    "step": {
      "name": "backLeg.step",
      "w": 12,
      "h": 11,
      "pivot": [
        6,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KcccccK..",
        "..KcccccccK.",
        "..KcdddddcK.",
        "..KKKKKKKKK.",
        "..iiiiiiiK..",
        "..iiiiiiiK..",
        ".KKgggggggK.",
        "KghhhhhhhggK",
        "KggggggggggK",
        ".KKKKKKKKKKK"
      ]
    },
    "lift": {
      "name": "backLeg.lift",
      "w": 12,
      "h": 9,
      "pivot": [
        5,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KcccccK..",
        "..KcccccccK.",
        "..KcdddddcK.",
        "..KKKKKKKKK.",
        ".KiiiiiiiK..",
        "KghhhhhhhKKK",
        "KggggggggggK",
        ".KKKKKKKKKKK"
      ]
    }
  },
  "frontLeg": {
    "stand": {
      "name": "frontLeg.stand",
      "w": 12,
      "h": 11,
      "pivot": [
        5,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KcccccK..",
        "..KcccccccK.",
        "..KcdddddcK.",
        "..KKKKKKKKK.",
        "..iiiiiiiK..",
        "..iiiiiiiK..",
        ".KKgggggggK.",
        "KghhhhhhhggK",
        "KggggggggggK",
        ".KKKKKKKKKKK"
      ]
    },
    "step": {
      "name": "frontLeg.step",
      "w": 12,
      "h": 11,
      "pivot": [
        4,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KcccccK..",
        "..KcccccccK.",
        "..KcdddddcK.",
        "..KKKKKKKKK.",
        "..iiiiiiiK..",
        "..iiiiiiiK..",
        ".KKgggggggK.",
        "KghhhhhhhggK",
        "KggggggggggK",
        ".KKKKKKKKKKK"
      ]
    },
    "lift": {
      "name": "frontLeg.lift",
      "w": 12,
      "h": 9,
      "pivot": [
        5,
        1
      ],
      "rows": [
        "...KKKKKKK..",
        "...KcccccK..",
        "..KcccccccK.",
        "..KcdddddcK.",
        "..KKKKKKKKK.",
        ".KiiiiiiiK..",
        "KghhhhhhhKKK",
        "KggggggggggK",
        ".KKKKKKKKKKK"
      ]
    }
  },
  "backArm": {
    "down": {
      "name": "backArm.down",
      "w": 10,
      "h": 9,
      "pivot": [
        6,
        3
      ],
      "rows": [
        "......KKK.",
        "...KKKccK.",
        ".KKeeKKccK",
        ".eeddedKcK",
        "KddddddKK.",
        "KddddddK..",
        "KdbbbddK..",
        ".KKKddK...",
        "....KK...."
      ]
    },
    "up": {
      "name": "backArm.up",
      "w": 11,
      "h": 12,
      "pivot": [
        7,
        12
      ],
      "rows": [
        "...KK......",
        ".KKddKK....",
        ".KdeeddK...",
        "KdeddeeK...",
        "KddddddK...",
        "KddddddK...",
        ".KdddddK...",
        ".KKddKKcK..",
        "..KKKccccK.",
        "..KKcccccK.",
        "....KKcccKK",
        "......KKK.."
      ]
    }
  },
  "frontArm": {
    "down": {
      "name": "frontArm.down",
      "w": 11,
      "h": 10,
      "pivot": [
        3,
        3
      ],
      "rows": [
        "..KKK......",
        "KKcccK.....",
        "KcccccKKK..",
        "KcccKKdddK.",
        "KcccKeeeedK",
        "KcccKdddddK",
        "KccKddddddK",
        ".KKKddbbbdK",
        "...KKddddK.",
        ".....KKKK.."
      ]
    },
    "forward": {
      "name": "frontArm.forward",
      "w": 16,
      "h": 8,
      "pivot": [
        3,
        3
      ],
      "rows": [
        "..KKKKK.KKKKK...",
        "KKcccccKKdeedKK.",
        "KccccccKddddeedK",
        "KccccccKdddddddK",
        ".KcccccKdddddddK",
        ".KcccccKKddddddK",
        ".KKKKKK.KKKddKK.",
        "...........KK..."
      ]
    },
    "up": {
      "name": "frontArm.up",
      "w": 11,
      "h": 13,
      "pivot": [
        3,
        11
      ],
      "rows": [
        "....KKKKK..",
        "....KddddK.",
        "...KdeeeeK.",
        "...KddddddK",
        "...KddddddK",
        "...KdddddK.",
        "..KcKdddKK.",
        "..KccKKKK..",
        ".KccccccK..",
        ".KcccccK...",
        "KKccccK....",
        "..KKccK....",
        "....KK....."
      ]
    }
  },
  "body": {
    "normal": {
      "name": "body.normal",
      "w": 31,
      "h": 17,
      "pivot": [
        20,
        10
      ],
      "rows": [
        "............KKK...........KKK..",
        "............KkkKKKKKKKKKKKkkK..",
        "............KkkkkkkkkkkkkkkkkK.",
        "..........KKKklkkkkkkkkkkklkkK.",
        ".KKK....KKkkKklllkkkkkkkklllK..",
        "..KkKKKKkkllkKKkklllllllllKKK..",
        "..KkkkkkllkkkKgKKkkllllllKggK..",
        "...lllllkkkkkKhhhKKkkkKKfgggK..",
        "..KkkkkkkkkkkKhhhhhKKKggffggK..",
        ".KkKKKKkkkkKKhhhhhhhgggggfggK..",
        "KKK....KKkK.KhhhhhhhgggggffgK..",
        ".........K..KKKKKKKKKKKKKKKKKK.",
        "...........KKffffffKfffKffffKK.",
        "...........KKffffffKfffiKffffKK",
        "............KKfffffKKKKKKffffKK",
        ".............KKKKKKKfffffffKKK.",
        "..............KKKKKKKKKKKKKK..."
      ]
    }
  },
  "head": {
    "normal": {
      "name": "head.normal",
      "w": 39,
      "h": 27,
      "pivot": [
        19,
        24
      ],
      "rows": [
        "..................K....................",
        "..................KK....KK.............",
        "..........KK.....KbbK.KKbK.............",
        "...........KKKK..KcbbKbbbbK............",
        "...........KbbbKKcccbbbbbbKKKKK........",
        "...........KKbbbcccbbbbbbbbbbbbK.......",
        ".........KKbbcccccbbbbbbbKKKKKbK.......",
        "........KbbbKKKKKKKKKKKKKiiiiiKbK......",
        "........KbKKfKiiiiiKfffKiimmmmiKK......",
        "K.......KKffKiimmmmiKfKiimoonmmiK.....K",
        "KKK....KfffKiimoonmmiKKiimnnnnmiK...KKK",
        "KddKK..KfffKiimnnnnmiKKiimmnnmmiK..KddK",
        ".KdddKKKfffKiimmnnmmiKKKiimmmmiKdKKbdK.",
        ".KdbdddKKfffKiimmmmiKdddKiiiiiKddKbbbK.",
        ".KdbbbdKKKKKdKiiiiiKdddddKeKKKddddKbdK.",
        "..KddbbKddcdddeKKKKddddddKeKKdddddKdK..",
        "...KdddKddcddKeKKddddddddKKKKdddddKK...",
        "....KdddKdccdKKKKddddddddKKKKddddKdK...",
        ".....KKKKdccdKKKKdddddddddKKdddddKK....",
        "........KdllllKKddddddddddKdlllldK.....",
        "........KdlllldddKddddddKKKdllllK......",
        ".........KdcccccddKKKKKKKKdddddK.......",
        ".........KdccccccdKKKKlllKdddddK.......",
        "..........KddcccccclllllKKddcdK........",
        "...........KKdcccccKlllKcccdKK.........",
        ".............KKdccccccKcccKK...........",
        "...............KKKKKKKKKKK............."
      ]
    },
    "hurt": {
      "name": "head.hurt",
      "w": 39,
      "h": 27,
      "pivot": [
        19,
        24
      ],
      "rows": [
        "..................K....................",
        "..................KK....KK.............",
        "..........KK.....KbbK.KKbK.............",
        "...........KKKK..KcbbKbbbbK............",
        "...........KbbbKKcccbbbbbbKKKKK........",
        "...........KKbbbcccbbbbbbbbbbbbK.......",
        ".........KKbbcccccbbbbbbbKKKKKbK.......",
        "........KbbbKKKKKKKKKKKKKiiiiiKbK......",
        "........KbKKfKiiiiiKfffKiimmmmiKK......",
        "K.......KKffKiimmmmiKfKiimoonmmiK.....K",
        "KKK....KfffKiimoonmmiKKiimnnnnmiK...KKK",
        "KddKK..KfffKiimnnnnmiKKiimmnnmmiK..KddK",
        ".KdddKKKfffKiimmnnmmiKKKiimmmmiKdKKbdK.",
        ".KdbdddKKfffKiimmmmiKdddKiiiiiKddKbbbK.",
        ".KdbbbdKKKKKdKiiiiiKdddddKKKKKddddKbdK.",
        "..KddbbKddcdddKKKKKdddddddddKdddddKdK..",
        "...KdddKddcdddKKKKddddddddKKKKddddKK...",
        "....KdddKdccdKKKdddddddddKKKdddddKdK...",
        ".....KKKKdccddKKKKddddddddKKKKdddKK....",
        "........KddccdddKdddddddddddKddddK.....",
        "........KddcccddddddKKKdddddddddK......",
        ".........KdcccccddKKKKKKKddddddK.......",
        ".........KdccccccdKKllllKddddddK.......",
        "..........KddcccccKKllllKdddcdK........",
        "...........KKdccccccKKKccccdKK.........",
        ".............KKdccccccccccKK...........",
        "...............KKKKKKKKKKK............."
      ]
    }
  },
  "hammer": {
    "rest": {
      "name": "hammer.rest",
      "w": 18,
      "h": 30,
      "pivot": [
        13,
        26
      ],
      "rows": [
        ".....KKKK.........",
        "...KKKKKgKKK......",
        "..KKKhhhKKggK.....",
        ".KKhhhhiiKgigK....",
        ".KKhiiiiiiiiigK...",
        "KKhhifhhiiiiiiK...",
        "KKhhfhfhhiKgiiK...",
        "KKhfhhhfhhKgiiK...",
        "KKhhhhfhhhKgiiK...",
        "KKhhfffhhhKgiiK...",
        ".KKhhhhhhKggggK...",
        ".KgKhhhhhKgggK....",
        "..KKKKKKKgggK.....",
        "....KKgggKKK......",
        "......KKKhK.......",
        ".......KhhgK......",
        ".......KhhhK......",
        "........KhhhK.....",
        "........KghhgK....",
        ".........KhhhK....",
        ".........KghhhK...",
        "..........KghhK...",
        "..........KghhhK..",
        "...........Kghhh..",
        "...........KgghhK.",
        "............Kghhh.",
        "............KgghgK",
        ".............KggK.",
        ".............KgK..",
        "..............K..."
      ]
    },
    "swing": {
      "name": "hammer.swing",
      "w": 30,
      "h": 15,
      "pivot": [
        1,
        13
      ],
      "rows": [
        "....................KKKK......",
        "..................KKKKKgKKK...",
        ".................KKKhhhKKggK..",
        "................KKhhhhiiKgigK.",
        "................KKhiiiiiiiiigK",
        "...............KKhhifhhiiiiiiK",
        "...............KKhhfhfhhiKgiiK",
        "...............KKhfhhhfhhKgiiK",
        ".......KKKKKKKKKKhhhhfhhhKgiiK",
        "..KKKKKggggggggKKhhfffhhhKgiiK",
        ".KgggggghhhhhhhhKKhhhhhhKggggK",
        ".KgghhhhggggggggKgKhhhhhKgggK.",
        "KggggggggggKKKKKKKKKKKKKgggK..",
        ".KKgggKKKKK........KKgggKKK...",
        "...KKK...............KKK......"
      ]
    }
  },
  "body_down": {
    "normal": {
      "name": "body_down.normal",
      "w": 42,
      "h": 38,
      "pivot": [
        22,
        26
      ],
      "rows": [
        "...KKKKKK.................................",
        ".KKhhhhhhK................................",
        "KhhhhhiihhK...............................",
        "KhiiiiiiihhK..............................",
        "KhihhhhiiihK..............................",
        "KhhhhhhhihhK..............................",
        "KhhhhhhhhhK...............................",
        ".KhhhhhhhhKK....K......K..................",
        ".KhhhhhhhhKK....KKK..KKbK.................",
        "..KKKhhhKKggK....KbKKbbbK.................",
        ".....KKK.KggK..KKKbbbbbbbKK...............",
        ".........KgggKKbbbbbbbbbbbbKK.............",
        "..........KgKKbbbbbbbbbKKKKbK.............",
        "..........KgKbbKKKKbbbKiiiiKbK............",
        "...........KKbKiiiiKKKiioniiKK............",
        "...........KKKiioniiKKinnnniKK............",
        "..........KddKinnnniKKiinniiKdK...........",
        "....KKK...KddKiinniiKdKiiiiKddK...........",
        ".....KdKKKddddKiiiiKdddKKKKddddK..........",
        "......KddddddddKKKKddddddddddddK..........",
        ".......KdddddddKddddddddKddddddK..........",
        "........KdddddKKKddddddKKKdddddK..........",
        ".........KddddddKKKddddddKKKddK...........",
        "..........KddddddKddddddddKdddK...........",
        ".........KkKddddddddKKKKddddddK...........",
        ".........KllKddddddKKKKKKddddK............",
        "........KklkkKdddddKKlllKdddKK............",
        "........KkKKKKKKddddKKKKdddKgKKK..........",
        ".......KKK....KKKKKdddddKKKggKccKK........",
        "................KKKKKKKKggggKccccKK.......",
        "................KKggggggggggKccccKgK......",
        "..................KKgggggggKKccccKggK.....",
        "....................KKgggKKcccccKggggK....",
        "......................KKKcccccccKgggggKK..",
        "........................KKcccccKKghgggggKK",
        "..........................KccKKKgghhhhhhgK",
        "...........................KK...KKggggghgK",
        "..................................KKKKKKKK"
      ]
    }
  }
};
