import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/* Map-margin engravings. Each was drawn as a vector, then every cell was
   matched to the Space Mono character whose shape covers it best -- so they
   are only right in that face, at a line height of 1. */
const SHIP = [
  '                                        y_',
  '                                        g@@MMgyL',
  '                                        gMMP"`',
  '                                     _u=NE',
  '                        y_      __~<"   gE"=L_',
  '                        M@MMgw=^" ______gE____jy_       _',
  '                        MMP"      NZTTTTTTTTTTTNy"=u_   gMggyy',
  '                        M          W:::"_:::|:::N_   "=LgMPT"',
  '                       }M          M::::|:::":::-W      gN',
  '                  dM###NM#N###g    W::::|:::_::::B      gEL',
  '                   M-::\\:::|::"N  yF:::|`::_":::_E ywwwwMNwwwwy',
  '                   3L::`-::--::3LyMwwm##MMP##mwyM  "M::"`:`|::3L',
  '                   gL::`L::--::Hgyyyyyyyggyyyyyyyy  B:::|::--::M',
  '                   W`::|:::|:::gPN""""""""""T""""7g B:::|:::L::g',
  '                  ggyyywgwwwyy_M 3p::::"-::::\\::::7gW::_"::|:::g',
  '                  TF`   M    `"`  N:::::L::::--:::-Myyywgwwwyy_M_',
  '                3MPPPPPPPPPTPPPPMgF::::_"::::|:::`jM"   gE   `T "_',
  '                 M-:::"_:::`|:::_M`:::-"____j"`::`MPPPPPPPPNPPPDg"_',
  '                 Wp::::|::::"`:_Mwm#PPPTNM"""TPH#wMM:::"-:::|:::3L"_',
  '                yUE::::":::::L-gywWyyyyyMNyyyyyyyyyM::::|:::"-::`M "_',
  '                F E::::-:::::L:Np:::::+`::::",::::`M::::|::::L:::3  %_',
  '               ) yL::::|::::--:`W::::::|:::::"_::::W::::|:::`L:::gL  %        _z"',
  '              _" W`:::-":::`!:::M::::::"::::::|:::yE:::_":::|::::g    %    _yMP',
  '         yyyyyg_yF`-__yyyyygy__-W::::::|:::::`|::-W--__yyyyyy__`yE     %_p#QP',
  '         3@PN@@MM#PT""""M"`""""MF:::::|`::::-+:::wMPMP""3E``"""PM    _p#TyP',
  '          MgM@@M_       M     yMyywwwmmmMM###mmwwyygF   gE        _yMMpy#`',
  '          3@MMM@@Mgggyy_M_    "`        gE         "    gg_yyygMM@@@@MM"',
  '           MWgyyZTPPMMMMMM@@MMMMggggggggMMgggggggMMMM@@@@@@MMMMMMPPTMM',
  '            M@@@@@@MMgg~ yyIITTPPPPPPNMMMMMMMMNPPPPPPTjIII _gggMMM@@ML',
  '             M@MMM@@@@Myg@@@@M`"@@@MM^HMMMMM^HMMM@M J@@@@Myg@@@@@@@@F',
  '              NMgggQQQMMMMMMMMgMM@@@Myg@@@@Myg@@@@MMMMMMMMMMMgQQQg@M',
  '               TM@@@@@@@@@MMMgggggggggggggggggggggggggMMM@@@@@@@@MP',
  '                 3M@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@M"',
  '                   "NMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMP',
  '_.-~^~-._.-~^~-.__.-~^~-._.-~^~-.__.-~^~-._.-~^~-.__.-~^~-._.-~^~-.__.-~^~-._.-~^~-.',
  '   ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _',
  '           ~~    ~     ~~~      ~~    ~     ~~~      ~~    ~     ~~~',
];

const SERPENT = [
  '                         y_    y',
  '                          NMgy NMy',
  '                           TMQgggggy_',
  '                         _gM@@@@MPNM@Mggy_',
  '                         M@@@@@M   M@@@@@@Mgy_',
  '                         M@@@@@@gyg@@@@@@MMMML',
  '                          M@@@@@@@@@@@Mgy_  xuyMy',
  '                _     _y@MPPMM@@@@@@@@@@@@@M   P',
  '                 MMggMPT::::: TPNMMMMMMMMMP"',
  '                  MMP ::::::::::_gMP',
  '                _MP":::::::_yggMP"',
  '               _M^::::::ygMPT"',
  '           egggM":::::yMP`',
  '            "M@F:::::gM`                   _',
  '             gM:::~mgM              ,      M_',
  '             M"::::_M"%_            JMgyyyg@W_',
  '           _gM:::::gF              _gMMTT""TTMMy _L',
  '          wM@W::%##Mmy            gMT`:::::::: 3MML',
  '            MW:::::M             gP:::::::: _::`3Mg           _Mgggy_yL        _',
  '            3E:::::M            gE::::ygMMMMg ::::Ny        yMPMM":"MMg        MMgy',
  '            3M::%#PMP#         yM::::_MF%_yFNM`:::`M_      gP :::::::"Ng      yMMP`',
  '            JM:::::NL          WL::::WF  "`  NM::::dW     gE:::yMMMy:::3y    gM@M',
  '             M_:::`yM__        M::::yM#m.   #PMg_:: M    _M:::gP   Np:: M  _M@@@E',
  '             3b::=PTME"       yM::::gE        3b::::ML   gE::-M     M-::3L M@@@P',
  '              M_::::"M        dW::::ML        dN::::WL   WL::qE     ML::HNg@@M"',
  '              3M::::_M        JW :: WL        JW :: WL   Ny: gF     3g  gE',
  '_.-~^~-._.-~^~-.__.-~^~-._.-~^~-.__.-~^~-._.-~^~-.__.-~^~-._.-~^~-.__.-~^~-._.-~^~-.',
  '   ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _.-~^~ ~^~-._ _',
  '           ~~    ~     ~~~      ~~    ~     ~~~      ~~    ~     ~~~',
];

const CHEST = [
  '         _ywMMMM@MMMMMMMMMMMMMMMMM@MMMMwy_',
  '       _MP"..gMMP"..............."TMMy .`3M_',
  '      _M`"""Q@M"""""""""""""""""""""N@M""" ML',
  '      W"... MM ..................... MM ... M',
  '     _M""""H@M""""""""^^^^^^^""""""""N@P""""NL',
  '     gE    y@E        M@@M@@M        g@L    gE',
  '    dMRRRRM@MRRRRRRRRRM@E 3@MRRRRRRRRRM@MRRRRME',
  '    dE....U@M.........M@M M@M.........W@L....gE',
  '    dE....U@M.........M@MyM@M.........W@L....gE',
  '    dNuuuum@MuuuuuuuuuMMMMMMMuuuuuuuuuW@HuuuugE',
  '    dE....U@M.........................W@L....gE',
  '    dE....U@M.........................W@L....gE',
  '    dNllllq@MlllllllllllllllllllllllllW@pllllgE',
  '    dE....U@M.........................W@L....gE _,y_',
  '    dE....U@M.........................W@L....gE %ggUT',
  'gMMMMgyyyyg@MyyyyyyyyyyyyyyyyyyyyyyyyyW@gyyyygMM@@@M',
  '`"T"""""""""""""""""""""""""""""""""""""""""""` """',
];

const ART = { ship: SHIP, serpent: SERPENT, chest: CHEST };

export type AsciiArtName = keyof typeof ART;

/** Decoration only: the words beside it must say what the picture says. */
export function AsciiArt({ name, className }: { name: AsciiArtName; className?: string }) {
  const lines = ART[name];
  const columns = Math.max(...lines.map((line) => line.length));
  return (
    <pre aria-hidden="true" className={cn('ascii-art', className)} style={{ '--columns': columns } as CSSProperties}>
      {lines.join('\n')}
    </pre>
  );
}
