/**
 * meme-generator-rs v0.2.3 内置的动态模板。
 *
 * sidecar 的 /meme/infos 不返回 GIF/静态标记，只有 params。
 * 这里白名单来自实跑校验：逐个调用 /memes/{key}/preview 后读取 /image/{id}
 * 的 Content-Type，image/gif 的即为动态模板。sidecar 升级后需重新核对。
 */
export const GIF_TEMPLATE_KEYS = new Set<string>([
  'applaud', 'arona_throw', 'backflip', 'beat_head', 'beat_up', 'blamed_mahiro',
  'bocchi_draft', 'capoo_draw', 'capoo_point', 'capoo_rip', 'capoo_rub', 'capoo_say',
  'capoo_stew', 'capoo_strike', 'chanshenzi', 'chase_train', 'chino_throw',
  'clauvio_twist', 'confuse', 'dog_dislike', 'douyin', 'eat', 'fade_away', 'fencing',
  'flash_blind', 'flick', 'flush', 'funny_mirror', 'garbage', 'genshin_eat',
  'gorilla_throw', 'guichu', 'hammer', 'head_butt', 'hit_screen', 'hug', 'hug_leg',
  'hutao_bite', 'jiamianqishi', 'jiubingfufa', 'jiujiu', 'jump', 'kick_ball',
  'kirby_hammer', 'kiss', 'klee_eat', 'knock', 'left_right_jump', 'lick_candy',
  'listen_music', 'loop', 'love_you', 'mahiro_readbook', 'maikease', 'nahida_bite',
  'nihaosaoa', 'pass_the_buck', 'pat', 'pepe_raise', 'petpet', 'play_baseball',
  'play_basketball', 'play_together', 'pound', 'printing', 'psyduck', 'punch',
  'pyramid', 'qiegewala', 'remote_control', 'repeat', 'rip_clothes', 'rise_dead',
  'roll', 'rotate_3d', 'rub', 'run_away', 'saimin_app', 'scratch_head', 'scroll',
  'shake_head', 'shiroko_pero', 'shishilani', 'shock', 'shuifandui', 'sphere_rotate',
  'spider', 'step_on', 'stickman_dancing', 'subject3', 'suck', 'swirl_turn',
  'tankuku_raisesign', 'tease', 'telescope', 'throw_gif', 'thump', 'thump_wildly',
  'tightly', 'tom_tease', 'trolley', 'turn', 'twist', 'vibrate', 'wallpaper',
  'walnut_zoom', 'wangjingze', 'washer', 'wave', 'weisuoyuwei', 'windmill_turn',
  'wooden_fish', 'worship', 'wunian', 'wuyage', 'yalidaye', 'zengxiaoxian',
]);
