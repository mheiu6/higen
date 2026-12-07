import { useRef, useState } from 'react';
import type { DeviceFamily } from './devices';

export type KbLang = 'en' | 'vi' | 'de' | 'zh';

interface VirtualKeyboardProps {
  family: DeviceFamily;
  height: number;
  enterKeyHint?: string;
  inputType?: string;
  lang: KbLang;
  onCycleLang: () => void;
  onType: (text: string) => void;
  onKey: (key: string) => void;
  onDismiss: () => void;
}

const IOS_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

// German QWERTZ — like a real German laptop keyboard: z/y swapped, umlauts and
// eszett are direct keys.
const DE_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'z', 'u', 'i', 'o', 'p', 'ü'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ö', 'ä'],
  ['y', 'x', 'c', 'v', 'b', 'n', 'm', 'ß'],
];

// Vietnamese: QWERTY base + a strip of precomposed letters. Tone marks and the
// remaining letters (ă â đ ê ô ơ ư) come through telex rules or direct keys.
const VI_ACCENT_ROW = ['ă', 'â', 'đ', 'ê', 'ô', 'ơ', 'ư'];

const IOS_NUM_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'],
  ['.', ',', '?', '!', "'"],
];

const ANDROID_NUM_ROW = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

// --- Vietnamese telex -------------------------------------------------------
// Two-key combos applied while typing on the virtual keyboard: the second key
// rewrites the previous letter (backspace + composed char).
const TELEX_PAIRS: Record<string, string> = {
  aa: 'â', aw: 'ă', ee: 'ê', oo: 'ô', ow: 'ơ', uw: 'ư', dd: 'đ',
};

const TELEX_TONES: Record<string, [string, string, string, string, string, string]> = {
  //           s(mắc)  f(huyền)  r(hỏi)   x(ngã)   j(nặng)  (dấu rưỡi tương đương giữa)
  a:  ['á', 'à', 'ả', 'ã', 'ạ', 'â'],
  ă:  ['ắ', 'ằ', 'ẳ', 'ẵ', 'ặ', 'ă'],
  â:  ['ấ', 'ầ', 'ẩ', 'ẫ', 'ậ', 'â'],
  e:  ['é', 'è', 'ẻ', 'ẽ', 'ẹ', 'ê'],
  ê:  ['ế', 'ề', 'ể', 'ễ', 'ệ', 'ê'],
  i:  ['í', 'ì', 'ỉ', 'ĩ', 'ị', 'i'],
  o:  ['ó', 'ò', 'ỏ', 'õ', 'ọ', 'ô'],
  ô:  ['ố', 'ồ', 'ổ', 'ỗ', 'ộ', 'ô'],
  ơ:  ['ớ', 'ờ', 'ở', 'ỡ', 'ợ', 'ơ'],
  u:  ['ú', 'ù', 'ủ', 'ũ', 'ụ', 'u'],
  ư:  ['ứ', 'ừ', 'ử', 'ữ', 'ự', 'ư'],
  y:  ['ý', 'ỳ', 'ỷ', 'ỹ', 'ỵ', 'y'],
};

// --- Chinese pinyin IME (lite) ----------------------------------------------
// Common characters per syllable + a few everyday multi-syllable words.
const PINYIN: Record<string, string> = {
  a: '啊 阿', ai: '爱 哎 哀', an: '安 按 岸', ang: '昂', ao: '奥 好 熬 傲',
  ba: '把 吧 八 爸', bai: '白 百 拜', ban: '半 班 办 版', bang: '帮 榜 棒', bao: '包 报 饱 宝',
  bei: '北 被 杯 背', ben: '本 奔', beng: '蹦', bi: '比 笔 必 避', bian: '边 变 便 遍',
  biao: '表 标', bie: '别', bin: '宾', bing: '并 病 冰', bo: '不 波 播',
  bu: '不 部 步 布', ca: '擦', cai: '才 菜 猜 财', can: '餐 参 残', cang: '藏 仓',
  cao: '草', ce: '测 侧 册', cen: '参', ceng: '层', cha: '茶 差 查 察',
  chai: '拆', chan: '产 馋', chang: '长 常 厂 场', chao: '超 吵 朝', che: '车 扯',
  chen: '陈 沉', cheng: '成 城 程 吃称', chi: '吃 迟 尺 池', chong: '冲 充', chou: '抽 丑',
  chu: '出 处 初 除 厨', chuan: '船 传 穿', chuang: '窗 床 创', chui: '吹 垂', chun: '春 纯',
  ci: '次 词 此 刺', cong: '从 聪', cu: '粗 醋', cui: '催 脆', cun: '村 存',
  cuo: '错 措', da: '大 打 达 答', dai: '带 待 代 戴', dan: '但 单 蛋 淡', dang: '当 党 挡',
  dao: '到 道 岛 刀', de: '的 得 德', dei: '得', deng: '等 灯 登', di: '地 第 低 弟',
  dian: '点 电 店 店', diao: '调 掉 钓', die: '爹 跌', ding: '定 订 顶', diu: '丢',
  dong: '东 冬 懂 动', dou: '都 斗 豆', du: '读 度 度 独', duan: '短 段 断', dui: '对 队',
  dun: '顿 吨 盾', duo: '多 躲', e: '饿 额 恶', en: '恩', er: '二 而 儿 耳',
  fa: '发 法 罚', fan: '反 饭 犯 翻', fang: '放 房 方 访', fei: '非 飞 费 肥', fen: '分 份 粉 愤',
  feng: '风 封 丰 疯', fo: '佛', fou: '否', fu: '服 复 福 夫 付', ga: '嘎',
  gai: '该 改 盖', gan: '干 感 敢 甘', gang: '刚 港 钢', gao: '高 告 糕', ge: '个 歌 格 隔',
  gei: '给', gen: '根 跟', geng: '更 耕', gong: '工 公 共 供', gou: '够 狗 沟',
  gu: '古 故 顾 骨', gua: '挂 瓜 刮', guai: '怪 拐', guan: '关 观 管 官', guang: '光 广 逛',
  gui: '贵 规 鬼 柜', gun: '滚 棍', guo: '国 过 果 锅', ha: '哈', hai: '还 海 孩 害',
  han: '汉 韩 含 寒', hang: '行 航 巷', hao: '好 号 浩', he: '和 河 喝 合', hei: '黑 嘿',
  hen: '很 恨', heng: '横 哼', hong: '红 洪 轰', hou: '后 候 猴', hu: '湖 户 虎 互',
  hua: '花 话 化 画', huai: '坏 怀', huan: '还 换 欢 环', huang: '黄 皇 荒 晃', hui: '会 回 灰 挥',
  hun: '婚 混 魂', huo: '或 火 活 货', ji: '几 机 己 计 级', jia: '家 加 价 假 驾', jian: '见 间 件 简 建',
  jiang: '将 江 讲 讲', jiao: '叫 教 交 角', jie: '接 街 结 姐 界', jin: '进 近 金 今', jing: '京 经 景 静 净',
  jiong: '窘', jiu: '就 九 久 酒', ju: '举 句 具 局 剧', juan: '卷 捐', jue: '决 觉 绝',
  jun: '军 均 俊', ka: '卡 咖', kai: '开 凯', kan: '看 砍 刊', kang: '扛 抗 康',
  kao: '考 靠', ke: '可 课 克 客 刻', ken: '肯 恳', keng: '坑', kou: '口 扣',
  ku: '苦 库 哭', kua: '夸 跨 挂', kuai: '快 块 筷', kuan: '宽 款', kuang: '况 矿 狂',
  kui: '亏 葵 恐愧', kun: '困 捆 昆', kuo: '扩 阔', la: '拉 啦 辣', lai: '来 莱 赖',
  lan: '蓝 篮 兰 懒', lang: '浪 郎 狼', lao: '老 劳 牢', le: '了 乐 勒', lei: '累 类 泪 雷',
  leng: '冷 愣', li: '里 理 力 利 例', lia: '俩', lian: '连 联 脸 练', liang: '两 量 凉 良',
  liao: '了 料 聊 疗', lie: '列 烈 裂', lin: '林 淋 临', ling: '零 铃 灵 龄', liu: '六 流 留 刘',
  long: '龙 笼 隆', lou: '楼 漏 露', lu: '路 露 卢 录', lv: '绿 旅 律 履', luan: '乱 卵',
  lun: '论 轮 伦', luo: '罗 洛 落 骡', ma: '妈 吗 马 骂', mai: '买 卖 麦 迈', man: '慢 满 蛮',
  mang: '忙 盲 芒', mao: '猫 毛 冒 贸', me: '么', mei: '没 美 每 妹 妹', men: '们 门 闷',
  meng: '梦 梦 蒙 盟', mi: '米 密 蜜 迷', mian: '面 免 棉 眠', miao: '秒 苗 描', mie: '灭 蔑',
  min: '民 敏', ming: '明 名 命 铭', mo: '莫 摸 模 摩 默', mou: '某 谋', mu: '木 目 母 幕 慕',
  na: '那 呐 拿 哪', nai: '奶 耐 乃', nan: '南 男 难', nang: '囊', nao: '脑 闹 恼',
  ne: '呢', nei: '内 那', nen: '嫩', neng: '能', ni: '你 尼 妮 匿',
  nian: '年 念 捻', niang: '娘 酿', niao: '鸟 尿', nie: '捏 镍', nin: '您',
  ning: '宁 拧 凝', niu: '牛 纽 扭', nong: '农 浓 弄', nu: '怒 努 奴', nv: '女 钕',
  nuan: '暖', nuo: '诺 挪', o: '哦 噢', ou: '欧 偶 呕', pa: '怕 拍 帕',
  pai: '拍 排 牌 派', pan: '盘 判 叛 攀', pang: '旁 胖 庞', pao: '跑 炮 泡 抛', pei: '配 陪 呸 培',
  pen: '盆 喷', peng: '朋 碰 捧 棚', pi: '批 皮 屁 疲', pian: '片 骗 便 篇', piao: '票 漂 飘',
  pie: '撇 瞥', pin: '品 拼 贫', ping: '平 评 瓶 苹 屏', po: '破 婆 泼 迫', pou: '剖',
  pu: '普 铺 朴 扑 谱', qi: '其 起 期 气 七 企', qia: '恰 卡 掐', qian: '前 钱 千 签 浅', qiang: '强 抢 墙 枪',
  qiao: '桥 巧 瞧 敲', qie: '切 且 茄', qin: '亲 琴 勤 寝', qing: '请 青 清 轻 情 晴', qiong: '穷 琼',
  qiu: '球 求 秋 丘', qu: '去 区 取 曲 趣', quan: '全 权 圈 劝 券', que: '确 却 缺 雀', qun: '群 裙',
  ran: '然 染 燃', rang: '让 嚷 攘', rao: '绕 扰 惹', re: '热 惹', ren: '人 任 认 仁',
  reng: '仍 扔', ri: '日', rong: '容 融 荣 绒', rou: '肉 柔', ru: '如 入 乳 儒',
  ruan: '软', rui: '瑞 锐 蕊', run: '润 闰', ruo: '若 弱 惹', sa: '撒 洒 萨',
  sai: '赛 塞 腮', san: '三 散 伞', sang: '桑 嗓 丧', sao: '扫 嫂 骚', se: '色 涩',
  sen: '森', seng: '僧', sha: '沙 傻 杀 啥', shai: '晒 筛', shan: '山 闪 善 衫',
  shang: '上 商 伤 赏', shao: '少 烧 勺 韶', she: '社 设 蛇 舍', shei: '谁', shen: '什 深 身 神 沈',
  sheng: '生 声 省 胜 升', shi: '是 时 十 事 市 师', shou: '手 首 收 受 售', shu: '书 数 树 属 术 输', shua: '刷 耍',
  shuai: '帅 甩 衰', shuan: '栓 拴 涮', shuang: '双 爽 霜', shui: '水 谁 睡 税', shun: '顺 瞬',
  shuo: '说 硕 烁', si: '四 思 似 私 死', song: '送 松 宋 颂', su: '素 速 苏 诉 宿', suan: '算 酸 蒜',
  sui: '随 岁 虽 碎 隋', sun: '孙 笋 损', suo: '所 索 锁 缩', ta: '他 她 它 塔 塌', tai: '太 台 抬 态 泰',
  tan: '谈 谈 弹 摊 坛', tang: '糖 堂 汤 躺 趟', tao: '套 桃 讨 淘 逃', te: '特 忒', teng: '疼 腾',
  ti: '题 提 体 替 踢', tian: '天 田 甜 添 填', tiao: '条 跳 挑 调', tie: '铁 贴 帖', ting: '听 停 厅 庭 挺',
  tong: '同 通 痛 桶 统', tou: '头 投 透 偷', tu: '图 突 土 吐 兔', tuan: '团 推湍', tui: '退 腿 推 褪',
  tun: '吞 屯 褪', tuo: '脱 托 拓 驼', wa: '挖 娃 瓦 袜 外', wai: '外 歪', wan: '完 万 晚 碗 玩',
  wang: '王 网 往 忘 望', wei: '为 位 未 味 微 围', wen: '问 文 闻 稳 温', weng: '翁 嗡', wo: '我 握 卧 沃',
  wu: '五 无 物 武 务 午', xi: '西 系 先 细 吸 喜', xia: '下 夏 峡 瞎 虾', xian: '先 现 线 显 限 鲜', xiang: '想 相 象 向 香 箱',
  xiao: '小 笑 消 校 效', xie: '些 写 谢 鞋 血', xin: '心 新 信 辛 芯', xing: '行 性 星 姓 型 幸', xiong: '雄 熊 兄 凶',
  xiu: '修 休 秀 锈', xu: '许 需 续 序 绪', xuan: '选 宣 旋 悬 玄', xue: '学 雪 血 穴', xun: '寻 训 讯 询 巡',
  ya: '呀 压 雅 鸭 牙', yan: '眼 演 严 言 烟 盐', yang: '样 阳 洋 扬 养', yao: '要 药 摇 遥 咬', ye: '也 业 夜 叶 页',
  yi: '一 以 已 意 义 议', yin: '因 引 音 银 印', ying: '应 影 迎 英 硬 赢', yo: '哟', yong: '用 永 勇 涌 拥',
  you: '有 又 由 友 游 油', yu: '于 与 语 玉 遇 雨 育', yuan: '元 员 原 远 院 愿 园', yue: '月 越 约 乐 阅', yun: '运 云 韵 允 匀',
  za: '杂 咋 砸', zai: '在 再 载 灾 栽', zan: '咱 赞 暂 攒', zang: '脏 葬 藏', zao: '早 造 糟 遭 枣',
  ze: '则 责 择 泽', zei: '贼', zen: '怎', zeng: '增 曾 赠', zha: '炸 扎 渣 诈',
  zhai: '宅 窄 摘 债', zhan: '站 战 展 沾 占', zhang: '张 章 长 掌 涨', zhao: '找 照 招 罩 爪', zhe: '这 者 着 浙',
  zhen: '真 阵 镇 震 针', zheng: '正 整 证 政 争 郑', zhi: '之 只 知 直 至 值', zhong: '中 种 重 众 钟 忠', zhou: '周 州 洲 州 舟',
  zhu: '住 主 珠 猪 竹 祝', zhua: '抓', zhuai: '拽 转', zhuan: '转 专 赚 传 砖', zhuang: '装 庄 壮 撞',
  zhui: '追 准 坠 锥', zhun: '准 准', zhuo: '桌 捉 琢 浊', zi: '字 自 子 紫 姿', zong: '总 纵 宗 综',
  zou: '走 奏 揍', zu: '组 足 族 祖 租', zuan: '钻 钻 攥', zui: '最 嘴 醉 罪', zun: '尊 遵',
  zuo: '做 作 坐 座 左 昨',
};

const PINYIN_WORDS: Record<string, string> = {
  nihao: '你好', xiexie: '谢谢', zaijian: '再见', zhongguo: '中国', diannao: '电脑',
  shouji: '手机', xuesheng: '学生', laoshi: '老师', pengyou: '朋友', gongzuo: '工作',
  xihuan: '喜欢', xuexiao: '学校', yinwei: '因为', suoyi: '所以', danshi: '但是',
  haizi: '孩子', jiayou: '加油', mingbai: '明白', renshi: '认识', shijian: '时间',
  shijie: '世界', dianhua: '电话', bangmang: '帮忙', kaixin: '开心', gaoxing: '高兴',
  duibuqi: '对不起', meiguanxi: '没关系', jintian: '今天', mingtian: '明天', zuotian: '昨天',
  xianzai: '现在', zheli: '这里', nali: '哪里', shenme: '什么', weishenme: '为什么',
  zenyang: '怎样', zemme: '怎么', keyi: '可以', yinggai: '应该', xuyao: '需要',
  hanyu: '汉语', zhongwen: '中文', yingyu: '英语', riben: '日本', meiguo: '美国',
};

function lookupPinyin(buf: string): string[] {
  const lower = buf.toLowerCase();
  const word = PINYIN_WORDS[lower];
  if (word) return word.split(' ');
  const chars = PINYIN[lower];
  if (chars) return chars.split(' ');
  return [];
}

/** True when any known syllable or word starts with the buffer — keeps the IME composing. */
function hasPinyinPrefix(buf: string): boolean {
  const lower = buf.toLowerCase();
  if (!lower) return false;
  for (const key of Object.keys(PINYIN)) if (key.startsWith(lower)) return true;
  for (const key of Object.keys(PINYIN_WORDS)) if (key.startsWith(lower)) return true;
  return false;
}

function formatReturnLabel(family: DeviceFamily, hint?: string, inputType?: string): { label: string; accent: boolean } {
  const h = (hint || '').toLowerCase();
  if (h === 'search' || inputType === 'search') return { label: family === 'android' ? '🔍' : 'search', accent: true };
  if (h === 'go') return { label: family === 'android' ? '→' : 'go', accent: true };
  if (h === 'send') return { label: family === 'android' ? '➤' : 'send', accent: true };
  if (h === 'next') return { label: family === 'android' ? '⇥' : 'next', accent: false };
  if (h === 'done') return { label: family === 'android' ? '✓' : 'done', accent: true };
  return { label: family === 'android' ? '↵' : 'return', accent: false };
}

const KB_LANG_LABEL: Record<KbLang, string> = { en: 'EN', vi: 'VI', de: 'DE', zh: '中' };

const STRIP_WORDS: Record<KbLang, string[]> = {
  en: ['the', 'I', 'and'],
  vi: ['và', 'của', 'không'],
  de: ['und', 'ich', 'nicht'],
  zh: [],
};

export function VirtualKeyboard({
  family,
  height,
  enterKeyHint,
  inputType,
  lang,
  onCycleLang,
  onType,
  onKey,
  onDismiss,
}: VirtualKeyboardProps) {
  const [shifted, setShifted] = useState(false);
  const [symbols, setSymbols] = useState(false);
  // Telex state: last emitted Vietnamese letter, used to rewrite pairs.
  const lastViRef = useRef<string>('');
  // Pinyin composition buffer.
  const [pyBuf, setPyBuf] = useState('');

  const isAndroid = family === 'android';
  const isIpad = family === 'ipad';
  const ret = formatReturnLabel(family, enterKeyHint, inputType);

  const emit = (text: string) => {
    onType(text);
  };

  /** Emit a rewritten char: backspace over the previous one, then insert. */
  const rewriteLast = (composed: string, nextLast: string) => {
    onKey('Backspace');
    emit(composed);
    lastViRef.current = nextLast;
  };

  const pressLetter = (ch: string) => {
    const raw = !symbols && shifted ? ch.toUpperCase() : ch;

    if (lang === 'vi') {
      const prev = lastViRef.current;
      const pair = TELEX_PAIRS[prev + ch];
      if (pair && !shifted) {
        rewriteLast(pair, pair);
        return;
      }
      if (!shifted && TELEX_TONES[prev] && 'sfrxj'.includes(ch)) {
        const t = TELEX_TONES[prev]['sfrxj'.indexOf(ch)];
        rewriteLast(t, t);
        return;
      }
      if (!shifted && prev === 'd' && ch === 'd') {
        rewriteLast('đ', 'đ');
        return;
      }
      lastViRef.current = raw.toLowerCase();
      emit(raw);
      if (shifted && !symbols) setShifted(false);
      return;
    }

    if (lang === 'zh') {
      const next = pyBuf + ch;
      if (lookupPinyin(next).length > 0 || hasPinyinPrefix(next)) {
        setPyBuf(next);
      } else {
        // No candidate extends the buffer: flush raw letters as-is.
        emit(raw);
        setPyBuf('');
      }
      return;
    }

    emit(raw);
    if (shifted && !symbols) setShifted(false);
  };

  /** Vietnamese precomposed accent key: direct char, feeds telex tone state. */
  const pressAccent = (ch: string) => {
    lastViRef.current = ch;
    emit(!symbols && shifted ? ch.toUpperCase() : ch);
    if (shifted && !symbols) setShifted(false);
  };

  const commitCandidate = (cand: string) => {
    emit(cand);
    setPyBuf('');
  };

  const pressSpace = () => {
    if (lang === 'zh' && pyBuf) {
      const cands = lookupPinyin(pyBuf);
      if (cands.length > 0) {
        commitCandidate(cands[0]);
        return;
      }
      setPyBuf('');
      return;
    }
    emit(' ');
  };

  const pressBackspace = () => {
    if (lang === 'zh' && pyBuf) {
      setPyBuf(pyBuf.slice(0, -1));
      return;
    }
    if (lang === 'vi') lastViRef.current = '';
    onKey('Backspace');
  };

  const pressEnter = () => {
    if (lang === 'zh' && pyBuf) {
      emit(pyBuf);
      setPyBuf('');
      return;
    }
    onKey('Enter');
  };

  const preventFocusLoss = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const baseRows = lang === 'de' ? DE_ROWS : IOS_ROWS;
  const rows = symbols ? IOS_NUM_ROWS : baseRows;
  const candidates = lang === 'zh' && pyBuf ? lookupPinyin(pyBuf) : [];

  const keyLabel = (k: string) => (!symbols && shifted ? k.toUpperCase() : k);

  const renderKey = (k: string) => (
    <button key={k} type="button" className="vk-key" onClick={() => pressLetter(k)}>
      {keyLabel(k)}
    </button>
  );

  return (
    <div
      className={`vk-root vk-${isAndroid ? 'android' : isIpad ? 'ipad' : 'iphone'} vk-lang-${lang}`}
      style={{ height: `${height}px` }}
      onMouseDown={preventFocusLoss}
      aria-label="Virtual keyboard"
    >
      {/* Top suggestion / candidate strip */}
      <div className="vk-strip">
        {lang === 'zh' ? (
          pyBuf ? (
            <>
              <span className="vk-strip-pinyin">{pyBuf}</span>
              <span className="vk-strip-sep" />
              {candidates.length === 0 && <span className="vk-strip-word">…</span>}
              {candidates.slice(0, 7).map((c, i) => (
                <button key={c + i} type="button" className="vk-strip-cand" onClick={() => commitCandidate(c)}>
                  {c}
                </button>
              ))}
              <button type="button" className="vk-strip-cand vk-strip-clear" onClick={() => setPyBuf('')}>
                ✕
              </button>
            </>
          ) : (
            <>
              <span className="vk-strip-word">拼音</span>
              <span className="vk-strip-sep" />
              <span className="vk-strip-word">type pinyin…</span>
            </>
          )
        ) : (
          <>
            {isAndroid && <span className="vk-strip-pill">G</span>}
            {STRIP_WORDS[lang].map((w, i) => (
              <Fragmentish key={w} idx={i} word={w} />
            ))}
          </>
        )}
      </div>

      {/* Android 4th top number row */}
      {isAndroid && !symbols && (
        <div className="vk-row vk-row-num">
          {ANDROID_NUM_ROW.map((n) => (
            <button key={n} type="button" className="vk-key vk-key-num" onClick={() => pressLetter(n)}>
              {n}
            </button>
          ))}
        </div>
      )}

      {/* Row 1 */}
      <div className="vk-row">
        {isIpad && !symbols && (
          <button type="button" className="vk-key vk-fn vk-ipad-tab" onClick={() => onKey('Tab')}>
            tab
          </button>
        )}
        {rows[0].map(renderKey)}
        {isIpad && (
          <button type="button" className="vk-key vk-fn vk-ipad-del" onClick={pressBackspace}>
            ⌫
          </button>
        )}
      </div>

      {/* Row 2 */}
      <div className={`vk-row ${!symbols ? 'vk-row-mid' : ''}`}>
        {rows[1].map(renderKey)}
        {isIpad && (
          <button
            type="button"
            className={`vk-key vk-fn vk-ipad-ret${ret.accent ? ' vk-accent' : ''}`}
            onClick={pressEnter}
          >
            {ret.label}
          </button>
        )}
      </div>

      {/* Row 3 */}
      <div className="vk-row">
        {!symbols ? (
          <button
            type="button"
            className={`vk-key vk-fn vk-shift${shifted ? ' active' : ''}`}
            onClick={() => setShifted((v) => !v)}
            title="Shift"
          >
            ⇧
          </button>
        ) : (
          <button type="button" className="vk-key vk-fn vk-shift" onClick={() => setSymbols(false)}>
            #+=
          </button>
        )}

        {rows[2].map(renderKey)}

        {isIpad && !symbols && (
          <>
            <button type="button" className="vk-key" onClick={() => pressLetter(',')}>
              ,
            </button>
            <button type="button" className="vk-key" onClick={() => pressLetter('.')}>
              .
            </button>
            <button
              type="button"
              className={`vk-key vk-fn vk-shift${shifted ? ' active' : ''}`}
              onClick={() => setShifted((v) => !v)}
            >
              ⇧
            </button>
          </>
        )}

        {!isIpad && (
          <button type="button" className="vk-key vk-fn vk-del" onClick={pressBackspace} title="Backspace">
            ⌫
          </button>
        )}
      </div>

      {/* Vietnamese precomposed accent strip */}
      {lang === 'vi' && !symbols && (
        <div className="vk-row vk-row-accent">
          {VI_ACCENT_ROW.map((c) => (
            <button key={c} type="button" className="vk-key vk-key-accent" onClick={() => pressAccent(c)}>
              {keyLabel(c)}
            </button>
          ))}
          {(['s', 'f', 'r', 'x', 'j'] as const).map((tone) => (
            <button key={tone} type="button" className="vk-key vk-key-accent" onClick={() => pressLetter(tone)} title={`Tone ${tone}`}>
              {tone}
            </button>
          ))}
        </div>
      )}

      {/* Bottom Row */}
      <div className="vk-row vk-row-bottom">
        <button
          type="button"
          className="vk-key vk-fn vk-mode"
          onClick={() => setSymbols((v) => !v)}
        >
          {symbols ? 'ABC' : isAndroid ? '?123' : '123'}
        </button>

        <button type="button" className="vk-key vk-fn vk-globe" onClick={onCycleLang} title="Switch keyboard language">
          {KB_LANG_LABEL[lang]}
        </button>

        {!isIpad && (
          <button type="button" className="vk-key vk-space" onClick={pressSpace}>
            {lang === 'zh' ? (pyBuf ? 'space = choose' : 'space') : isAndroid ? 'English' : 'space'}
          </button>
        )}
        {isIpad && (
          <button type="button" className="vk-key vk-space" onClick={pressSpace}>
            space
          </button>
        )}

        {isAndroid && (
          <button type="button" className="vk-key vk-fn vk-dot" onClick={() => pressLetter('.')}>
            .
          </button>
        )}

        {isIpad ? (
          <button type="button" className="vk-key vk-fn vk-dismiss" onClick={onDismiss} title="Hide keyboard">
            ⌨⌄
          </button>
        ) : (
          <button
            type="button"
            className={`vk-key vk-fn vk-ret${ret.accent ? ' vk-accent' : ''}`}
            onClick={pressEnter}
          >
            {ret.label}
          </button>
        )}
      </div>

      {/* Home indicator bar on modern iOS / Android */}
      {!isAndroid && <div className="vk-home-pad" />}
    </div>
  );
}

/** Tiny inline word pill for the suggestion strip. */
function Fragmentish({ word, idx }: { word: string; idx: number }) {
  return (
    <>
      {idx > 0 && <span className="vk-strip-sep" />}
      <span className="vk-strip-word">{word}</span>
    </>
  );
}
