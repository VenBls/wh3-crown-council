import {type CSSProperties} from 'react'
import {Anchor,Anvil,Axe,Bird,Castle,CloudMoon,CookingPot,Eclipse,Eye,Factory,Feather,Flame,Footprints,Gem,MountainSnow,MoonStar,Orbit,Pyramid,Rat,ShieldHalf,ShieldPlus,Snowflake,Sprout,Sun,Trees,Compass,Crown,type LucideIcon} from 'lucide-react'
import {type Sheet} from '../shared/realms'
const crests:Record<string,LucideIcon>={Eagle:Bird,Anchor,Anvil,Axe,Castle,CloudMoon,CookingPot,Eclipse,Eye,Factory,Feather,Flame,Footprints,Gem,MountainSnow,MoonStar,Orbit,Pyramid,Rat,ShieldHalf,ShieldPlus,Snowflake,Sprout,Sun,Trees,Compass}
export function palette(s:Sheet):CSSProperties{
 return {'--hue':s.hue,'--gold':s.accent,'--name-size':Math.max(15, Math.min(22,132/s.assembly.length))+'px'} as CSSProperties
}
const forms={
 城邦:'M50 6L88 20 83 62Q79 81 50 96Q21 81 17 62L12 20Z',
 要塞:'M50 5L75 12 91 28 91 67 69 88 50 96 31 88 9 67 9 28 25 12Z',
 林地:'M50 3 Q68 23 82 31 Q103 74 50 97 Q-3 74 18 31 Q32 23 50 3Z',
 兽群:'M50 5 70 25 91 12 85 48 75 73 50 97 25 73 15 48 9 12 30 25Z',
 战帮:'M50 4 62 19 88 12 82 39 95 58 73 70 69 88 50 95 31 88 27 70 5 58 18 39 12 12 38 19Z',
 舰队:'M50 6A44 44 0 1 1 49.99 6Z',
 营地:'M50 7 89 28 89 70 50 93 11 70 11 28Z',
 氏族:'M50 5 94 78 50 93 6 78Z'
}
export function Crest({kit,mini=false}:{kit:Sheet,mini?:boolean}){
 const Rune=crests[kit.crest]||Crown
 const frame=forms[kit.style]
 return <svg className={mini?'arms mini':'arms'} viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="var(--gold)">
  <path d={frame} strokeWidth={mini?3.8:2.2} fill="var(--hue)"/>
  <path d={frame} fill="#060e1966" strokeWidth={mini?0:1.25} transform="translate(5 5) scale(.9)"/>
  {!mini&&<path d="M47 16L50 12 53 16 50 20ZM47 82L50 78 53 82 50 86Z" fill="var(--gold)"/>}
  <Rune x={mini?24:27} y={(mini?24:27)+(kit.style==='氏族'?9:0)} width={mini?52:46} height={mini?52:46} strokeWidth={mini?1.85:1.45} color="var(--gold)"/>
 </svg>
}
