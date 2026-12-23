import typography from '@tailwindcss/typography';
import plugin from 'tailwindcss/plugin';

const c = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    // 整站只有一组中性色和一对“电位”色，数值在 src/styles/global.css 中按主题切换
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ground: c('ground'),
      raise: c('raise'),
      ink: c('ink'),
      mute: c('mute'),
      faint: c('faint'),
      neg: c('neg'),
      pos: c('pos'),
      // 图片与视频之上固定使用的深浅色，不随主题变化
      film: '#121016',
      bone: '#ede9e4',
    },
    fontFamily: {
      // 人的部分：标题、姓名
      song: ['"Lab Song"', '"Noto Serif SC"', '"Source Han Serif SC"', '"Songti SC"', 'STSong', 'SimSun', 'serif'],
      // 首屏大标题，同一款宋体的细字重
      display: ['"Lab Song Display"', '"Lab Song"', '"Noto Serif SC"', '"Source Han Serif SC"', '"Songti SC"', 'STSong', 'SimSun', 'serif'],
      // 正文
      sans: [
        '"B612"',
        '"PingFang SC"',
        '"HarmonyOS Sans SC"',
        '"MiSans"',
        '"Microsoft YaHei UI"',
        '"Microsoft YaHei"',
        '"Noto Sans SC"',
        'system-ui',
        'sans-serif',
      ],
      // 机器的部分：编号、日期、读数
      mono: ['"B612 Mono"', 'ui-monospace', 'Consolas', '"PingFang SC"', '"Microsoft YaHei UI"', 'monospace'],
    },
    fontSize: {
      tag: ['0.8125rem', { lineHeight: '1.5' }],
      note: ['0.875rem', { lineHeight: '1.75' }],
      body: ['1rem', { lineHeight: '1.85' }],
      lead: ['clamp(1.0625rem, 0.98rem + 0.4vw, 1.3125rem)', { lineHeight: '1.8' }],
      head: ['clamp(1.25rem, 1.08rem + 0.75vw, 1.75rem)', { lineHeight: '1.45' }],
      title: ['clamp(1.75rem, 1.3rem + 2vw, 3.25rem)', { lineHeight: '1.28' }],
      page: ['clamp(2.5rem, 1.6rem + 4vw, 5.5rem)', { lineHeight: '1.12' }],
      hero: ['clamp(2.75rem, 1.35rem + 8.2vw, 5.25rem)', { lineHeight: '1.14' }],
      // 仅供不支持容器单位的旧浏览器；正常情况下首屏标题按行宽算字号，见 Story.astro
      'hero-wide': ['clamp(3.25rem, min(5.35vw, 11svh), 5.6rem)', { lineHeight: '1.14' }],
      read: ['clamp(1.5rem, 1.2rem + 1.2vw, 2.375rem)', { lineHeight: '1.1' }],
      scene: ['clamp(2.25rem, 1.35rem + 3.3vw, 4.875rem)', { lineHeight: '1.2' }],
    },
    extend: {
      maxWidth: { prose: '38rem' },
      transitionTimingFunction: { out: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      typography: {
        DEFAULT: {
          css: {
            '--tw-prose-body': 'rgb(var(--c-mute))',
            '--tw-prose-headings': 'rgb(var(--c-ink))',
            '--tw-prose-bold': 'rgb(var(--c-ink))',
            '--tw-prose-links': 'rgb(var(--c-ink))',
            '--tw-prose-bullets': 'rgb(var(--c-faint))',
            '--tw-prose-counters': 'rgb(var(--c-faint))',
            '--tw-prose-quotes': 'rgb(var(--c-ink))',
            '--tw-prose-quote-borders': 'rgb(var(--c-ink) / 0.2)',
            '--tw-prose-hr': 'rgb(var(--c-ink) / 0.14)',
            '--tw-prose-code': 'rgb(var(--c-ink))',
            maxWidth: '38rem',
            fontSize: '1rem',
            lineHeight: '1.9',
            strong: { fontWeight: '400' },
            em: { fontStyle: 'normal', color: 'rgb(var(--c-ink))' },
            h3: { fontWeight: '400', fontSize: 'clamp(1.25rem, 1.08rem + 0.75vw, 1.75rem)', lineHeight: '1.45', marginTop: '1.9em', marginBottom: '0.6em' },
            'h3:first-child': { marginTop: '0' },
            'ul > li': { paddingLeft: '0.2em' },
          },
        },
      },
    },
  },
  plugins: [
    typography,
    // 首页叙事的左右分栏：宽度足够且为横向画面时启用，与 src/scripts/story.ts 中的判断一致
    plugin(({ addVariant }) => {
      addVariant('wide', '@media (min-width: 1024px) and (min-aspect-ratio: 11/10)');
      // 横置的手机：文字块高过屏幕，改为正常流式排布
      addVariant('short', '@media (max-height: 540px) and (min-aspect-ratio: 13/10)');
      // 竖着拿的矮屏手机：首屏文字收紧，把高度让给画面；更矮时再省去说明
      addVariant('low', '@media (max-height: 700px) and (max-aspect-ratio: 13/10)');
      addVariant('lower', '@media (max-height: 620px) and (max-aspect-ratio: 13/10)');
    }),
  ],
};
