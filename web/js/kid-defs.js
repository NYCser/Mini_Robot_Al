/* TỰ SINH từ bridge/src/kid_defs.json bằng `node bridge/scripts/gen_kid_defs.mjs` — ĐỪNG sửa tay. */
MR.KID_DEFS = {
 "from": "06:00",
 "to": "21:00",
 "max": 5,
 "types": [
  {
   "id": "alarm",
   "emoji": "⏰",
   "label": "Báo thức",
   "hint": "Chuông reo và robot gọi em dậy",
   "color": "#f59e0b"
  },
  {
   "id": "study",
   "emoji": "📚",
   "label": "Nhắc học bài",
   "hint": "Robot rủ em vào giờ học",
   "color": "#3b82f6"
  },
  {
   "id": "water",
   "emoji": "💧",
   "label": "Uống nước",
   "hint": "Nhắc đều đặn trong ngày",
   "color": "#06b6d4"
  },
  {
   "id": "stretch",
   "emoji": "🤸",
   "label": "Vận động",
   "hint": "Robot hướng dẫn một động tác",
   "color": "#22c55e"
  },
  {
   "id": "cheer",
   "emoji": "🌟",
   "label": "Khen em",
   "hint": "Lời khen động viên",
   "color": "#eab308"
  },
  {
   "id": "bedtime",
   "emoji": "🌙",
   "label": "Đi ngủ",
   "hint": "Chúc ngủ ngon rồi robot đi ngủ",
   "color": "#8b5cf6"
  },
  {
   "id": "face",
   "emoji": "😄",
   "label": "Làm mặt vui",
   "hint": "Robot đổi biểu cảm chào em",
   "color": "#ec4899"
  },
  {
   "id": "lesson",
   "emoji": "🃏",
   "label": "Ôn từ vựng",
   "hint": "Cùng học một chủ đề",
   "color": "#f97316"
  }
 ],
 "tones": {
  "bird": "🐦 Chim hót",
  "bell": "🔔 Chuông reo",
  "music": "🎵 Nhạc vui",
  "drum": "🥁 Trống"
 },
 "volumes": {
  "low": 40,
  "mid": 65,
  "high": 80
 },
 "volumeLabels": {
  "low": "🔈 Nhỏ",
  "mid": "🔉 Vừa",
  "high": "🔊 To"
 },
 "alarmPhrases": {
  "a1": "Dậy thôi {name} ơi, trời sáng rồi!",
  "a2": "Chào buổi sáng {name}! Hôm nay mình cùng học điều mới nhé!",
  "a3": "Ting ting! {name} ơi, dậy vươn vai nào!",
  "a4": "Một, hai, ba… dậy nào {name}!"
 },
 "snooze": [
  0,
  5,
  10
 ],
 "study": {
  "phrases": {
   "p1": "{name} ơi, đến giờ học {min} phút rồi nhé!",
   "p2": "Ting ting! Giờ học vui đến rồi, {name} sẵn sàng chưa?",
   "p3": "Mình học một chút nhé {name}, xong rồi đi chơi!"
  },
  "minutes": [
   5,
   10,
   15
  ]
 },
 "water": {
  "phrase": "{name} ơi, uống một ngụm nước nào!",
  "every": [
   60,
   90,
   120
  ]
 },
 "stretch": {
  "moves": {
   "reach": {
    "label": "🙆 Vươn tay lên cao",
    "text": "{name} ơi, giơ hai tay lên cao, vươn thật cao nào!"
   },
   "jump": {
    "label": "🦘 Nhảy tại chỗ",
    "text": "Nhảy tại chỗ năm cái cùng mình nhé {name}!"
   },
   "shoulder": {
    "label": "🔄 Xoay vai",
    "text": "{name} ơi, xoay hai vai thật chậm nào, một, hai, ba!"
   }
  }
 },
 "cheer": {
  "styles": {
   "effort": {
    "label": "💪 Chăm chỉ",
    "text": "{name} hôm nay rất chăm chỉ, mình tự hào về em!"
   },
   "smart": {
    "label": "🧠 Thông minh",
    "text": "{name} giỏi quá, em học nhanh lắm!"
   },
   "kind": {
    "label": "💛 Tốt bụng",
    "text": "{name} là người bạn tốt bụng, mình quý em lắm!"
   }
  }
 },
 "bedtime": {
  "wishes": {
   "w1": "Đến giờ đi ngủ rồi, chúc {name} ngủ ngon!",
   "w2": "{name} ơi, mai mình lại chơi nhé. Chúc em mơ đẹp!",
   "w3": "Chúc {name} một giấc ngủ thật ngoan!"
  }
 },
 "expressions": {
  "2": "😄 Vui",
  "4": "😲 Ngạc nhiên",
  "5": "🧐 Tập trung",
  "7": "🗣️ Nói chuyện"
 },
 "greet": "Xin chào {name}!",
 "lessonKinds": {
  "vocab": "🃏 Học từ",
  "quiz": "❓ Đố vui",
  "listen": "👂 Nghe & nhắc lại",
  "story": "📖 Nghe kể chuyện"
 },
 "templateAllowed": [
  "expression",
  "say",
  "lesson",
  "alarm",
  "remind"
 ]
};
