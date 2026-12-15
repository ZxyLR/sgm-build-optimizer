// Shared names for the compositing layers exposed by the gallery and the designer.
// These are editor controls, not names or descriptions from the game.
(() => {
  'use strict';
  const languages = ['en', 'es', 'pt-br', 'ja', 'ko', 'fr', 'de', 'ru'];
  const rows = {
    '隐藏 {0}': ['Hide {0}', 'Ocultar {0}', 'Ocultar {0}', '{0}を非表示', '{0} 숨기기', 'Masquer {0}', '{0} ausblenden', 'Скрыть: {0}'],
    '显示 {0}': ['Show {0}', 'Mostrar {0}', 'Mostrar {0}', '{0}を表示', '{0} 표시', 'Afficher {0}', '{0} einblenden', 'Показать: {0}'],
    '底纹背景': ['Background', 'Fondo', 'Fundo', '背景', '배경', 'Fond', 'Hintergrund', 'Фон'],
    '顶部外框': ['Top frame', 'Marco superior', 'Moldura superior', '上枠', '상단 프레임', 'Cadre supérieur', 'Oberer Rahmen', 'Верх рамки'],
    '角色立绘': ['Portrait', 'Retrato', 'Retrato', '立ち絵', '일러스트', 'Portrait', 'Porträt', 'Портрет'],
    '底部铭牌': ['Nameplate', 'Placa inferior', 'Placa inferior', '下部ネームプレート', '하단 명판', 'Plaque du bas', 'Namensschild', 'Табличка'],
    '属性/等级': ['Element / level', 'Elemento / nivel', 'Elemento / nível', '属性／レベル', '속성 / 레벨', 'Élément / niveau', 'Element / Stufe', 'Стихия / уровень'],
    '战力文字': ['Score text', 'Puntuación', 'Pontuação', 'スコア表示', '점수 표시', 'Score', 'Punktzahl', 'Значение силы'],
    '背景与立绘': ['Background & art', 'Fondo e ilustración', 'Fundo e arte', '背景と立ち絵', '배경 및 일러스트', 'Fond et illustration', 'Hintergrund und Motiv', 'Фон и портрет'],
    '属性与等级': ['Element & level', 'Elemento y nivel', 'Elemento e nível', '属性とレベル', '속성 및 레벨', 'Élément et niveau', 'Element und Stufe', 'Стихия и уровень'],
    '浮雕文字': ['Embossed text', 'Texto en relieve', 'Texto em relevo', '浮き彫り文字', '양각 글자', 'Texte en relief', 'Prägeschrift', 'Рельефный текст'],
    '全息底纹': ['Holo pattern', 'Fondo holográfico', 'Fundo holográfico', 'ホロ模様', '홀로그램 무늬', 'Motif holographique', 'Holo-Muster', 'Голографический узор'],
    '左右卡槽暗底': ['Slot shadows', 'Sombras laterales', 'Sombras laterais', '左右の溝の影', '좌우 홈 그림자', 'Ombres latérales', 'Seitenschatten', 'Тени по бокам'],
    '顶部横梁': ['Top rail', 'Barra superior', 'Barra superior', '上部バー', '상단 가로대', 'Barre du haut', 'Obere Leiste', 'Перекладина'],
    '左侧晶柱': ['Left crystal', 'Cristal izquierdo', 'Cristal esquerdo', '左の結晶柱', '왼쪽 수정 기둥', 'Cristal gauche', 'Kristall links', 'Левый кристалл'],
    '右侧短柱': ['Right post', 'Pilar derecho', 'Pilar direito', '右の短柱', '오른쪽 기둥', 'Pilier droit', 'Säule rechts', 'Правая стойка'],
    '底部底座': ['Base', 'Base', 'Base', '台座', '받침대', 'Socle', 'Sockel', 'Основание'],
    '右侧小钻框': ['Right gem rim', 'Borde de la gema', 'Aro da gema', '右の宝石枠', '오른쪽 보석 테두리', 'Serti de droite', 'Edelsteinrand', 'Оправа справа'],
    '变种铭牌底': ['Variant plate', 'Placa de variante', 'Placa da variante', 'バリアント名の台座', '변형 명판', 'Plaque de variante', 'Variantenschild', 'Плашка варианта'],
    '变种铭牌框': ['Variant rim', 'Marco de variante', 'Aro da variante', 'バリアント名の枠', '변형 명판 테두리', 'Cadre de variante', 'Variantenrand', 'Рамка варианта'],
    '角色铭牌底': ['Character plate', 'Placa de personaje', 'Placa de personagem', 'キャラ名の台座', '캐릭터 명판', 'Plaque du personnage', 'Figurenschild', 'Плашка персонажа'],
    '角色铭牌框': ['Character rim', 'Marco de personaje', 'Aro de personagem', 'キャラ名の枠', '캐릭터 명판 테두리', 'Cadre du personnage', 'Figurenrand', 'Рамка персонажа'],
    '骷髅头底座': ['Skull base', 'Base de calaveras', 'Base das caveiras', 'ドクロ台座', '해골 받침대', 'Socle des crânes', 'Schädelsockel', 'Панель черепов'],
    '4 颗骷髅头': ['4 skulls', '4 calaveras', '4 caveiras', 'ドクロ4個', '해골 4개', '4 crânes', '4 Schädel', '4 черепа'],
    '战力内槽': ['Score inset', 'Base de puntos', 'Base dos pontos', 'スコアの台座', '점수판', 'Fond du score', 'Punktefeld', 'Панель силы'],
    '战力外框': ['Score rim', 'Marco de puntos', 'Aro dos pontos', 'スコア枠', '점수판 테두리', 'Cadre du score', 'Punkterand', 'Рамка силы'],
    '属性内盘': ['Element disc', 'Disco elemental', 'Disco elemental', '属性の台座', '속성판', 'Disque élémentaire', 'Elementscheibe', 'Диск стихии'],
    '属性外环': ['Element ring', 'Aro elemental', 'Aro elemental', '属性リング', '속성 테두리', 'Anneau élémentaire', 'Elementring', 'Кольцо стихии'],
    '属性图标': ['Element icon', 'Icono elemental', 'Ícone elemental', '属性アイコン', '속성 아이콘', 'Icône élémentaire', 'Elementsymbol', 'Значок стихии'],
    '等级内底': ['Level disc', 'Disco de nivel', 'Disco do nível', 'レベルの台座', '레벨판', 'Disque de niveau', 'Stufenscheibe', 'Диск уровня'],
    '等级外环': ['Level ring', 'Aro de nivel', 'Aro do nível', 'レベルリング', '레벨 테두리', 'Anneau de niveau', 'Stufenring', 'Кольцо уровня'],
    '全部铭牌文字': ['All plate text', 'Todos los textos', 'Todos os textos', 'プレートの全文字', '명판 전체 글자', 'Tous les textes', 'Alle Schriftzüge', 'Все надписи'],
  };
  window.SGM_LAYER_I18N = {
    text(key, lang) {
      if (!Object.hasOwn(rows, key)) return null;
      return lang === 'zh' ? key : rows[key][languages.indexOf(lang)] ?? null;
    },
  };
})();
