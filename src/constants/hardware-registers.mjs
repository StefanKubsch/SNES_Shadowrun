// SNES memory-mapped registers (B-bus PPU/APU ports $2100-$2183, CPU registers
// $4200-$421F, DMA channel registers $4300-$437F), named as in the Nintendo
// Development Manual Book I (Ressources/book1_text.pdf):
// - chapter 27 "PPU Registers", PDF pages 115-139 (printed 2-27-1 to 2-27-25),
// - chapter 28 "CPU Registers", PDF pages 140-152 (printed 2-28-1 to 2-28-13).
// The read ports $2138-$213B share their manual names with the write ports; they
// carry an RD prefix here. The OCR text of the DMA pages (PDF 149-152) only
// partly preserves the register names; the DMA names below follow the
// documented fields (parameters, B-bus address, A1 table address and bank,
// data address/count, indirect bank, A2 table address, line counter).
// Hardware behaviour stays documented in the source contracts that use it.

// PPU and APU ports (chapter 27).
export const INIDISP = 0x2100; // forced blank and brightness
export const OBJSEL = 0x2101; // object size and name base
export const OAMADDL = 0x2102;
export const OAMADDH = 0x2103;
export const OAMDATA = 0x2104;
export const BGMODE = 0x2105;
export const MOSAIC = 0x2106;
export const BG1SC = 0x2107;
export const BG3SC = 0x2109;
export const BG4SC = 0x210a;
export const BG12NBA = 0x210b;
export const BG34NBA = 0x210c;
export const BG1HOFS = 0x210d;
export const BG2HOFS = 0x210f;
export const BG3VOFS = 0x2112;
export const BG4VOFS = 0x2114;
export const VMAINC = 0x2115; // VRAM address increment mode
export const VMADDL = 0x2116; // VRAM word address, low byte
export const VMADDH = 0x2117;
export const VMDATAL = 0x2118; // VRAM data write, low byte
export const VMDATAH = 0x2119;
export const M7SEL = 0x211a;
export const M7A = 0x211b; // mode 7 matrix A, also the signed multiplicand
export const M7B = 0x211c; // mode 7 matrix B, also the multiplier
export const M7C = 0x211d;
export const M7D = 0x211e;
export const M7X = 0x211f;
export const M7Y = 0x2120;
export const CGADD = 0x2121; // CGRAM colour index
export const CGDATA = 0x2122; // CGRAM data write, low then high byte
export const W12SEL = 0x2123;
export const W34SEL = 0x2124;
export const WOBJSEL = 0x2125;
export const WH0 = 0x2126;
export const WH1 = 0x2127;
export const WH3 = 0x2129;
export const WBGLOG = 0x212a;
export const WOBJLOG = 0x212b;
export const TM = 0x212c; // main screen layers
export const TS = 0x212d; // sub screen layers
export const TMW = 0x212e;
export const TSW = 0x212f;
export const CGSWSEL = 0x2130;
export const CGADSUB = 0x2131;
export const COLDATA = 0x2132; // fixed colour data
export const SETINI = 0x2133;
export const MPYL = 0x2134; // signed multiplication result, low byte
export const MPYH = 0x2136;
export const SLHV = 0x2137; // software latch of the H/V counters
export const RDVRAML = 0x2139;
export const RDVRAMH = 0x213a;
export const OPHCT = 0x213c; // latched horizontal counter
export const OPVCT = 0x213d; // latched vertical counter
export const STAT77 = 0x213e;
export const STAT78 = 0x213f;
export const APUIO0 = 0x2140; // APU communication port 0
export const APUIO1 = 0x2141;
export const APUIO2 = 0x2142;
export const APUIO3 = 0x2143;

// CPU registers (chapter 28).
export const NMITIMEN = 0x4200; // NMI, timer IRQ and automatic controller read enable
export const WRIO = 0x4201;
export const WRMPYA = 0x4202; // unsigned multiplicand
export const WRMPYB = 0x4203; // unsigned multiplier; writing starts the multiplication
export const WRDIVL = 0x4204; // unsigned dividend, low byte
export const WRDIVH = 0x4205;
export const WRDIVB = 0x4206; // divisor; writing starts the division
export const MDMAEN = 0x420b; // general purpose DMA channel enable
export const HDMAEN = 0x420c; // HDMA channel enable
export const MEMSEL = 0x420d;
export const RDNMI = 0x4210;
export const HVBJOY = 0x4212; // VBlank, HBlank and controller busy status
export const RDDIVL = 0x4214; // division quotient, low byte
export const RDDIVH = 0x4215;
export const RDMPYL = 0x4216; // multiplication product or division remainder, low byte
export const RDMPYH = 0x4217;
export const STDCNTRL1L = 0x4218; // standard controller I, low byte

// DMA channel registers $43x0-$43xA (chapter 28, x = channel 0-7).
export const DMA_CHANNEL_STRIDE = 0x10; // register distance between two channels
export const DMAP0 = 0x4300; // transfer mode and direction
export const BBAD0 = 0x4301; // B-bus target port

// Register fields used across modules (same chapters; NMITIMEN PDF 140,
// HVBJOY PDF 146, STAT78 PDF 137).
/** NMITIMEN bit 7: NMI at the start of VBlank. */
export const NMITIMEN_NMI_ENABLE = 0x80;
/** NMITIMEN bit 0: automatic reading of the standard controllers. */
export const NMITIMEN_AUTO_JOYPAD = 0x01;
/** HVBJOY bit 7: VBlank. */
export const HVBJOY_VBLANK = 0x80;
/** STAT78 bit 4: 1 on a PAL console. */
export const STAT78_PAL = 0x10;
