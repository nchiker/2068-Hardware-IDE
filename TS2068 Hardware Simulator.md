# **TS2068 Hardware Simulator**

## **Project Architecture & Technical Specification — Version 1.0**

Project direction established

Browser-based

Full hardware simulation

The project should be designed as a **browser-based, fully functional, modular TS2068 computer simulator with an interactive hardware design environment**.

The important distinction is that we aren't building a TS2068 emulator with a few upgrade settings. We're building a computer simulation platform in which the hardware configuration determines how the virtual computer actually operates.

You should be able to:

- Start with the original Timex Sinclair 2068.

- Replace the processor with a faster Z80.

- Install additional RAM.

- Replace the original ULA with a redesigned implementation.

- Change video timing and graphics capabilities.

- Add additional sound hardware.

- Change ROM configurations.

- Add expansion hardware.

- Boot the resulting machine.

- Run existing TS2068 software where compatible.

- Write and run software specifically for your redesigned hardware.

- Compare the performance of different configurations.

I would also make the simulator capable of representing machines that never physically existed.

For example, you could design a hypothetical 1985 TS2068 successor, test its architecture, and run software on it without building any hardware.

# **1. Overall product design**

I'd divide the application into four major environments.

**Hardware Designer**

Visually assemble, replace, configure and connect hardware components.

**Architecture Explorer**

Inspect memory maps, buses, clocks, interrupts and hardware relationships.

**Computer Runtime**

Boot the machine, interact with BASIC, load programs and run software.

**Debugging & Benchmarking**

Inspect CPU activity, memory, video, sound, performance and hardware behavior.

All four environments work with the same underlying hardware configuration.

For example, replacing the ULA in the Hardware Designer should immediately change the architecture diagram and the behavior of the running computer.

## **Suggested main interface**

[GitHub - pmandes/atari-130xe-replica: Atari 130XE (64x4) Assy No. CA200519 motherboard replica · GitHub](https://images.openai.com/static-rsc-4/k1--VQAdJgkQZcgNKx9TvUJCXPSm-vwV8o1iPMoEsztNwVctEnnMpBGnr7w2hZ32TsmmlCWZqUCJtgjWxMRBtdPYttxGLFJnLRbBAJBr1ycs3uCS9sOInK6S92ZNj9xszNcIbyuc0XKISpQJFqJJkEOQwcXL4tWth9wZpZJZ3UM?purpose=inline)

[github.com](https://github.com/pmandes/atari-130xe-replica?utm_source=chatgpt.com)

I'd use a desktop-oriented browser layout with:

- Left sidebar: machine components and hardware library.

- Center: interactive motherboard or running computer.

- Right sidebar: selected component properties.

- Bottom panel: diagnostics, console and performance.

- Top toolbar: machine selection, save, load, reset and run.

The interface should be usable on a tablet, but the initial design should prioritize desktop browsers.

# **2. Hardware architecture**

The original TS2068 becomes the reference implementation.

[Timex 2068 – Retro Fixer](https://images.openai.com/static-rsc-4/pviOPyWy_-ognXyn69fayAacfIyofhpmfbmD5otJ5q_oaamqSocA-fr5oW_aeVqN0R2VhnLdQTvM9VzcDzg3yZPlZ4WW_gKogTqTi5u2isO_9JNRlrcO76roDatmBeEprF6iG31mVPz5a5Jx4qFZipR_XikpxoMthCV-rWO7GsU?purpose=inline)

[retrofixer.it](https://retrofixer.it/en/timex-2068/?utm_source=chatgpt.com)

The simulator should have a hardware definition for every component.

A machine is assembled from these definitions, rather than being hardcoded as one indivisible computer.

### **Original TS2068 baseline**

| Component | Reference configuration                 |
| --------- | --------------------------------------- |
| CPU       | Z80A-compatible, approximately 3.58 MHz |
| RAM       | 48 KB                                   |
| ROM       | 24 KB                                   |
| ULA       | Original TS2068 SCLD                    |
| Sound     | AY-3-8912                               |
| Video     | Standard Sinclair and Timex video modes |
| Keyboard  | TS2068 keyboard matrix                  |
| Joystick  | Timex joystick interfaces               |
| Storage   | Cassette interface                      |
| Expansion | Cartridge and expansion bus             |

The baseline must reproduce the original machine's memory layout, I/O decoding, interrupts, video behavior and timing as accurately as the implementation allows.

One important point: the original TS2068 is not simply a ZX Spectrum with a different keyboard. Its SCLD, extended video modes, memory arrangement, cartridge support and port behavior must be modeled independently.

### **Hardware component categories**

I'd establish these component families:

| Family     | Replaceable components                           |
| ---------- | ------------------------------------------------ |
| Processing | Z80, Z80 variants, experimental CPUs             |
| Clock      | Main oscillator, clock divider, turbo controller |
| Memory     | SRAM, ROM, bank controllers, MMU                 |
| Video      | Original SCLD, enhanced ULA, custom graphics     |
| Sound      | AY, dual AY, enhanced sound                      |
| I/O        | Keyboard, joystick, serial, parallel             |
| Storage    | Cassette, cartridge, SD, IDE                     |
| Expansion  | RAM expansion, video cards, coprocessors         |

The component library should grow independently of the emulator itself.

# **3. The most important design decision: hardware simulation**

I recommend a device-oriented simulation architecture, similar in principle to established hardware emulators such as MAME.

MAME's memory architecture is particularly relevant because it separates address spaces, memory mapping, device connections and bus contention instead of treating the machine as one monolithic program.

MAME Documentation 0.289 documentation

### **Proposed architecture**

**Browser Application**

React + TypeScript

**Machine Configuration Manager**

Hardware definitions · Connections · Compatibility · Saved machines

## **Emulation Core**

CPU

Memory & MMU

System Bus

ULA / Video

AY Sound

I/O Controllers

Clock & Timing

Expansion Devices

**WebAssembly Runtime**

High-performance emulation and audio/video processing

**Browser Display & Input**

Canvas · Web Audio · Keyboard · Joystick · Debugger

### **Technology choices**

| Area                    | Recommended technology       |
| ----------------------- | ---------------------------- |
| Application             | React + TypeScript           |
| UI styling              | CSS / Tailwind               |
| Hardware diagrams       | SVG                          |
| Interactive motherboard | SVG initially                |
| CPU simulation          | Rust compiled to WebAssembly |
| Memory and bus          | Rust                         |
| Video rendering         | Canvas 2D initially          |
| Advanced video          | WebGL if needed              |
| Sound                   | Web Audio API                |
| Background simulation   | Web Worker                   |
| Configuration storage   | IndexedDB                    |
| Configuration files     | JSON                         |
| Testing                 | Vitest + Rust tests          |

I would avoid putting the emulation engine in JavaScript. The browser interface can be TypeScript, but the actual machine should be independent of the UI.

Rust/WebAssembly provides a good foundation for this separation.

## **4. CPU simulation**

The CPU should be its own replaceable component.

The initial CPU implementation should be a Z80-compatible core with:

- All documented Z80 instructions.

- DD, FD, CB and ED prefix handling.

- IX and IY registers.

- Interrupt modes 0, 1 and 2.

- NMI support.

- HALT and EI behavior.

- Accurate flags.

- Cycle counting.

- Bus access callbacks.

- Save/restore of CPU state.

I'd use a cycle-aware CPU implementation rather than an instruction-only implementation.

This is important because changing the CPU clock should not simply make everything faster by multiplying the emulation speed.

The CPU must interact with the bus and other devices at appropriate simulated times.

### **Processor library**

| Processor           | Purpose                               |
| ------------------- | ------------------------------------- |
| Z80A                | Original TS2068                       |
| Z80B                | Faster Z80 configuration              |
| Z80 at custom clock | Experimental overclocking             |
| Z180                | Experimental alternative architecture |
| eZ80                | Experimental advanced architecture    |

Not all processors will be compatible with the original motherboard. The compatibility engine must distinguish between a compatible replacement and a redesigned motherboard requiring additional support.

**Important:** Keep the CPU interface generic enough to accommodate another processor architecture later. Do not assume every future CPU will use Z80 registers or instructions.

## **5. Memory subsystem**

This deserves special attention.

The original TS2068 uses a 64 KB logical address space, with memory selectable in eight 8 KB chunks. Its Home, Extension and Dock banks must be modeled faithfully.

ManualsLib+1

The simulator should represent memory as actual devices connected to a mapping system.

For example:

**Example: TS2068 logical memory map**

Illustrative address regions; the actual active mapping depends on bank selection.

E000–FFFF

Home RAM

C000–DFFF

Home RAM

A000–BFFF

Home RAM

8000–9FFF

Home RAM

6000–7FFF

Video RAM

4000–5FFF

Video RAM

2000–3FFF

Home RAM

0000–1FFF

Home ROM

The simulator should also support:

- 48 KB original RAM.

- 64 KB and 128 KB configurations.

- 256 KB, 512 KB and 1 MB expansions.

- Bank-switched memory.

- Cartridge ROM.

- Custom ROM.

- Memory-mapped expansion devices.

- Custom MMUs.

The important design principle is that RAM capacity and CPU addressability are separate concepts.

A 1 MB RAM installation does not mean the Z80 suddenly has a 1 MB address space.

The MMU or banking controller determines how that memory is accessed.

## **6. ULA and video subsystem**

This is arguably the most interesting part of the project.

The TS2068 SCLD is not just a screen generator. It participates in memory access, video timing, CPU clock generation, interrupts and other system functions.

ManualsLib+1

I would make the ULA an entirely replaceable device.

[Timex Sinclair 2068 | 8bits4ever](https://images.openai.com/static-rsc-4/wYugovucH0VIn6Q4acb44LCZSV08bTsTyXI9tpc6E3HVq3Zm4CEb9GbELLcLVopH6Z1Bq_e-DVodo8pZH-ObalSTbY-GXVKolk-jAZZfBMtN4hgqUJT1XOMHKmpnWETr0pBbxMnELmEA4etQfCgQ4OIzuFyU0jsvkHuJLqxZgLw?purpose=inline)

[ULA (ZX Spectrum 16 48k) - RetroSix Wiki](https://images.openai.com/static-rsc-4/kWGX46AK7vkxx4JjefVVb5KRuyGvq6vLT-jDpcCOvbVoD3XWsgGOux9yu35ueyUlWf1_bmOekEXCGg8oY62XrzV-0E9Y3E4zNuXTNm8DbWjNTrfpSe74Isf7tLVFx7VooHwFA2Vh-REzH-_--01XWal6QliJ4Fo52XWXS4uEn64?purpose=inline)

[Xosera - FPGA-Based Retro Video Graphics | Hackaday.io](https://images.openai.com/static-rsc-4/vJcEeAU9gmRxX_LiQRxfprsWJge9e0Bre03iz_S1lr0T5v_QN5nC7dGcEqcePQKhXAcTcfKmhwnXXHdZEL6emT1gCEeQhIOTpLtwTsg_CGFXN8K3ZINVHbvtaeECu_SyLIGSkV9NX75CYISnaIjSkMUOIAS5923xrgad7pwVTfw?purpose=inline)

9

### **Original ULA**

The original implementation must reproduce:

- Standard 256 × 192 display.

- Timex extended-color mode.

- Timex high-resolution mode.

- Attribute and pixel memory organization.

- Border and synchronization timing.

- Interrupt generation.

- CPU contention and video memory access.

### **Experimental ULA library**

I'd initially define these as experimental devices:

| ULA           | Capabilities                         |
| ------------- | ------------------------------------ |
| Original SCLD | Original TS2068 behavior             |
| SCLD Enhanced | Improved timing and additional modes |
| ULA 128       | Expanded color and graphics          |
| ULA 256       | 256-color indexed graphics           |
| ULA HD        | Higher-resolution graphics           |
| Custom ULA    | User-defined video architecture      |

These are proposed designs, not existing compatible chips.

One particularly interesting experiment would be to create a graphics processor that supports:

- 320 × 200 at 256 colors.

- 512 × 192 at 16 colors.

- Hardware sprites.

- Hardware scrolling.

- Separate graphics memory.

- Reduced or eliminated color clash.

This would let you investigate the architecture of a much more capable 8-bit computer.

I would keep the video output independent of the ULA implementation. Each ULA should produce a standardized video frame or pixel stream for the browser renderer.

That way, replacing the graphics hardware doesn't require replacing the display interface.

# **7. Clock and timing system**

This needs to be a separate subsystem rather than a CPU setting.

The original TS2068 has distinct CPU and video timing references. Its technical documentation identifies the 14.112 MHz master oscillator and 3.579545 MHz color reference. The CPU's nominal clock is approximately 3.528 MHz.

TS2068TM.doc+1

The timing engine should support:

- CPU clock.

- Video clock.

- Sound clock.

- Peripheral clocks.

- Clock dividers.

- Wait states.

- Bus contention.

- Interrupt timing.

- Independent clock domains.

For example, a CPU running at 7 MHz should not automatically cause the video subsystem to run twice as fast.

The simulator needs to model the relationship between these clocks.

I recommend a deterministic master-tick scheduler, with each device advancing according to its own clock and timing rules.

This also gives us the ability to simulate slower or faster hardware without changing the underlying software architecture.

# **8. System bus and peripheral architecture**

Every component should communicate through a defined hardware interface.

For example, a CPU shouldn't directly manipulate the AY sound chip or write directly to a graphics framebuffer.

Instead, it communicates through the system bus.

The bus handles:

- Memory reads and writes.

- I/O reads and writes.

- Interrupt requests.

- Bus arbitration.

- Wait states.

- Device selection.

- Timing and contention.

### **Proposed device interfaces**

These are conceptual Rust interfaces, not a requirement to use these exact signatures.

```
pub trait HardwareDevice {
    fn reset(&mut self);
    fn advance(&mut self, master_ticks: u64);
    fn save_state(&self) -> DeviceState;
    fn load_state(&mut self, state: &DeviceState);
}

pub trait MemoryDevice: HardwareDevice {
    fn read(&mut self, address: u16) -> BusResult<u8>;
    fn write(&mut self, address: u16, value: u8) -> BusResult<()>;
}

pub trait IoDevice: HardwareDevice {
    fn read_port(&mut self, port: u16) -> Option<u8>;
    fn write_port(&mut self, port: u16, value: u8);
}

pub trait InterruptSource: HardwareDevice {
    fn interrupt_pending(&self) -> bool;
}
```

The actual implementation will need richer interfaces for timing, bus arbitration, DMA, device identification and state serialization.

### **Expansion devices**

I would treat expansion devices as independent components, too.

Examples:

- RAM expansion board.

- Disk interface.

- SD storage controller.

- Serial interface.

- Parallel printer interface.

- Graphics accelerator.

- Additional sound chip.

- Hardware sprite controller.

- DMA controller.

A graphics accelerator should be able to access memory independently of the CPU if its hardware design supports that behavior.

This will be important for experimenting with more advanced hardware.

# **9. Hardware configuration system**

This is the heart of the entire project.

A machine configuration should describe the components, their connections and their properties.

For example:

```
{
  "machine": {
    "name": "TS2068 Turbo",
    "base": "ts2068"
  },
  "components": {
    "cpu": {
      "type": "z80",
      "clock_hz": 7159090
    },
    "memory": {
      "type": "expanded",
      "ram_kb": 256,
      "rom_kb": 24
    },
    "ula": {
      "type": "scld_original"
    },
    "sound": {
      "type": "ay8912",
      "count": 1
    },
    "storage": {
      "type": "cassette"
    }
  },
  "compatibility": {
    "original_ts2068": true
  }
}
```

This is an illustrative configuration format. The actual schema should be versioned and validated.

### **Hardware compatibility engine**

When someone changes a component, the system should evaluate its compatibility.

For example:

**Experiment: Replace the original CPU**

Original CPU  
**Z80A**

Replacement  
**Z80B @ 7.16 MHz**

Compatible interface

Z80 bus architecture

Needs verification

RAM timing and ULA contention

Needs verification

CPU and peripheral clock relationships

Compatibility should be determined by actual device specifications, not simply by component names.

I'd implement three compatibility levels:

1. **Compatible:** Can be installed without modifying the other components.

2. **Compatible with modifications:** Requires additional components, configuration or hardware changes.

3. **Incompatible:** Cannot operate with the current architecture.

The system should explain why a combination is incompatible and, when possible, suggest what needs to change.

# **10. The actual running computer**

A full simulator needs more than a CPU and memory model.

It needs to provide an interactive computer experience.

[Adventures in 2068 Video – Timex/Sinclair Computers](https://images.openai.com/static-rsc-4/P8gdGzniyL07iWOiHGCRcj7JhRcWR8ahTh9nMOCcuipYDT_KEcUB-8mZhJp18KN8CxMMKbnu2adbNYn0hnM6UBwRxoPdgqvqhxDlq8zIGoR5zARcxQquZRjo4XQ93CK-wH7_I4cLNiQ2-eOxSmTaxbQFbHhqawhYwWJtzIaI7_M?purpose=inline)

[timexsinclair.com](https://www.timexsinclair.com/blog/adventures-in-2068-video/?utm_source=chatgpt.com)

### **Runtime features**

| Feature    | Requirement                       |
| ---------- | --------------------------------- |
| Power on   | Cold boot                         |
| Reset      | Hardware reset                    |
| BASIC      | Boot original ROM                 |
| Keyboard   | Virtual TS2068 keyboard           |
| Joystick   | Configurable virtual joystick     |
| Cassette   | Load and save TS2068 tape formats |
| Cartridge  | Load cartridge images             |
| ROM        | Load custom ROM images            |
| Sound      | Real-time AY audio                |
| Screen     | Real-time video                   |
| Pause      | Freeze simulation                 |
| Step       | Execute individual instructions   |
| Speed      | Normal, accelerated, throttled    |
| Save state | Capture complete machine state    |

The cassette subsystem should eventually support native TS2068 tape formats rather than assuming Spectrum tape compatibility.

### **Software compatibility**

I'd establish three categories:

- **Original software:** Software intended for the original TS2068.

- **Enhanced software:** Software designed for particular upgrades.

- **Experimental software:** Software designed for entirely new simulated machines.

Each saved machine should report its compatibility status.

For example, an original TS2068 game should run on a turbo machine where the hardware remains compatible, but a game that relies on precise timing may need a compatibility clock or original-speed mode.

# **11. Debugging and benchmarking**

I would make this a first-class part of the application, not something added at the end.

This is where the simulator becomes a genuinely useful hardware engineering tool.

### **CPU debugger**

- Registers AF, BC, DE, HL.

- Alternate register set.

- IX, IY, SP and PC.

- Interrupt state.

- Current instruction.

- Disassembly.

- Instruction count.

- Clock cycles.

- Breakpoints.

- Memory inspection.

### **Hardware monitoring**

**CPU monitor**

Clock, instructions, utilization, wait states.

**Memory monitor**

Banks, usage, mapping, reads and writes.

**Video monitor**

Resolution, frames, refresh, contention.

**Sound monitor**

Channels, frequencies, mixer and output.

### **Benchmarking**

I'd include standard benchmark programs as well as user-defined tests.

You could run the same program on:

- Original TS2068.

- TS2068 with a faster CPU.

- TS2068 with expanded RAM.

- TS2068 with a redesigned ULA.

- Your own custom computer.

Compare:

- Execution time.

- Z80 instruction throughput.

- Memory access time.

- Graphics rendering speed.

- Sprite performance.

- Sound processing.

- Frame rate.

An important distinction: the simulator should report both simulated hardware performance and actual browser execution performance. They are not the same thing.

# **12. Saving and sharing machines**

Every configuration should be a self-contained, portable project.

I'd support:

| File       | Purpose                              |
| ---------- | ------------------------------------ |
| `.ts2068`  | Complete machine configuration       |
| `.tsrom`   | ROM image                            |
| `.tscart`  | Cartridge image                      |
| `.tstape`  | Cassette image                       |
| `.tsstate` | Complete machine save state          |
| `.tshw`    | Custom hardware component definition |

The exact extensions are proposed.

A project should be able to include a machine configuration, ROM references, expansion definitions and benchmark results.

The application should also have a built-in hardware library with original components and community-created components.

# **13. Browser execution architecture**

There is one technical issue worth addressing early: running a computer simulator in a browser while simultaneously rendering video, generating audio and updating a visual hardware designer.

I would separate these activities.

**Main browser thread**

React interface, hardware designer, controls, configuration editor

**Emulation Web Worker**

Runs the virtual machine independently of the UI.

CPU execution

Memory / bus

ULA timing

Sound generation

Peripheral scheduling

Debugger

**Video output**

Canvas / WebGL

**Audio output**

Web Audio

**Persistent storage**

IndexedDB

The Web Worker should execute the emulation core compiled to WebAssembly.

The application should not send every CPU instruction back to the main browser thread. Instead, it should exchange batches of information:

- Video frames.

- Audio samples.

- Debugger snapshots.

- Performance statistics.

- Input events.

- Machine state changes.

This keeps the interface responsive.

I'd also make the simulation deterministic. Given the same hardware configuration, ROM, inputs and starting state, it should produce the same results.

That will make debugging and comparing hardware configurations much easier.

# **14. Testing and hardware accuracy**

I would establish a formal hardware qualification process.

We need to know whether a simulated machine actually behaves like the hardware it's supposed to represent.

### **Original TS2068 qualification**

The original configuration must pass tests covering:

1. CPU instruction correctness.

2. CPU clock and cycle timing.

3. Memory mapping and banking.

4. ROM initialization.

5. Keyboard scanning.

6. Joystick input.

7. AY sound generation.

8. All three original display modes.

9. Interrupt generation.

10. Cartridge and expansion behavior.

11. Cassette loading and saving.

The Timex Sinclair 2068 Technical Manual should be the primary hardware reference, supplemented by actual ROM behavior and hardware test results.

### **Reference emulator**

I'd use **ZEsarUX as the primary external qualification reference**, with EightyOne and Fuse as supplementary comparison options. These should help establish whether our original machine implementation behaves correctly, but they should not become dependencies of the simulator itself.

I'd also maintain automated regression tests so that changing a ULA or memory controller doesn't inadvertently break the original machine.

Every experimental component should have its own tests.

For hardware that cannot be verified against a physical machine, label it appropriately as simulated or experimentally validated.

# **15. Development roadmap**

I would not attempt to build the entire project at once. The most important thing is to establish the hardware architecture correctly before adding experimental components.

## **Development milestones**

1. **M1 — Application foundation**

   First deliverable

   - Browser application.

   - Original TS2068 motherboard visualization.

   - Component library.

   - Hardware configuration format.

   - Interactive component selection.

   - Original machine architecture diagram.

2. **M2 — Original TS2068 emulation**

   - Z80 CPU.

   - Memory and banking.

   - Original SCLD.

   - AY sound.

   - Keyboard and joystick.

   - ROM boot and BASIC.

3. **M3 — Complete computer experience**

   - Cassette support.

   - Cartridge support.

   - Virtual keyboard.

   - Audio and video.

   - Save states.

   - Software loading.

4. **M4 — Hardware replacement**

   - Replace CPU.

   - Change CPU clock.

   - Expand RAM.

   - Change ROM.

   - Replace sound hardware.

   - Compatibility engine.

5. **M5 — Experimental ULA**

   - Enhanced graphics.

   - Custom video timing.

   - Additional colors.

   - Sprites.

   - Scrolling.

   - Custom graphics memory.

6. **M6 — Hardware laboratory**

   - Custom hardware definitions.

   - Expansion devices.

   - Benchmarking.

   - Architecture comparison.

   - Import/export.

   - Community hardware library.

## **16. Suggested project structure**

I'd organize the repository as follows:

```
ts2068-hardware-lab/
│
├── apps/
│   └── web/
│       ├── src/
│       │   ├── components/
│       │   ├── motherboard/
│       │   ├── architecture/
│       │   ├── designer/
│       │   ├── runtime/
│       │   ├── debugger/
│       │   └── benchmarks/
│       └── public/
│
├── crates/
│   ├── emulator-core/
│   ├── cpu/
│   ├── memory/
│   ├── system-bus/
│   ├── timing/
│   ├── video/
│   ├── audio/
│   ├── io/
│   ├── peripherals/
│   ├── hardware-registry/
│   └── wasm-bridge/
│
├── hardware/
│   ├── machines/
│   │   ├── ts2068/
│   │   ├── ts2068-turbo/
│   │   └── ts3068-experimental/
│   │
│   ├── processors/
│   ├── memory/
│   ├── ula/
│   ├── sound/
│   ├── storage/
│   └── expansion/
│
├── roms/
├── cartridges/
├── tests/
│   ├── cpu/
│   ├── memory/
│   ├── video/
│   ├── audio/
│   └── machines/
│
├── docs/
│   ├── architecture/
│   ├── hardware/
│   ├── emulator/
│   └── development/
│
└── Cargo.toml
```

This structure allows the emulator engine, hardware definitions and web interface to develop independently.

# **17. Initial predefined machines**

I'd ship with four configurations, although only one needs to be fully implemented initially.

[Timex Sinclair 2068 – Wikipedia, wolna encyklopedia](https://images.openai.com/static-rsc-4/HwZwD6xyjWU1GH078wkbq87h_ZxQj8oBsCT-mH6YH3lai-PZOQK70awTYZPeXwshbRWmMtiwusaMgZwcwCHUxjv0-ra2zTsLGLEQYmMu5M4G7BD0DREaYVAso8tEB_QYwnTAK-TfA-IeQqt4SQMU_-Cj2Lndk3si3PCm8_05svs?purpose=inline)

**1. Original TS2068**

Reference machine

Original CPU, RAM, ROM, SCLD and sound hardware.

[The +3s Project](https://images.openai.com/static-rsc-4/WPeuV84RjtzLKwwMSytEXANuvoK40kD4fLvRUm85x4dh-FMlHFx2fe5OyYgoCjMTCxAyGFMKMj0Qryk_rvDKWiHRkXaaGsiqB-AkArCwYCMUfKJWc3a0d7Ed1-z9x7sUbrHVBBFLkv8AhOAtLVWw2wruPzR3u7c9pLDS7CfJQhw?purpose=inline)

**2. TS2068 Turbo**

Faster processor, 256 KB RAM, expanded storage and original video.

[HDMI ISA graphics card for vintage PCs by improving the Graphics Gremlin - YKM's Corner on the Web](https://images.openai.com/static-rsc-4/U8sdpzpq_Xhlu7xzlR6eADfq9uQi4Kko8xmwkKcGodWc2EFYD5yrZ2trXNK1b5d096N-DpSrdUw6hNw7Mhj9WWe6Jn53xfhxmq4xAwlK4uq_9j_uZihd0BxWw9_DGBwzWOseGjS5KFMYTa6_i5bqlrMZZo35mfa10211T0uEqS4?purpose=inline)

**3. TS2068 Enhanced**

Redesigned ULA, enhanced graphics, expanded sound and memory.

[The Case for Modern 8-Bit Computing](https://images.openai.com/static-rsc-4/Vtqn7cIwRuxiXXYPe6fKByxNLvHsGTFLi-wypgPOqRm-R3NpHFHmoNHEE5J86hddxILQ4vp8Ogg84HNFjIyiNFd3QoaXZXjpiRjOW13Dt60ysO83pshufe3KIyLclVOwsyNrkRm_mXaF1mMdtO69RuD5codVr_piNK5_tUJg3q0?purpose=inline)

**4. TS3068 Experimental**

A substantially redesigned successor architecture.

I particularly like having the TS3068 as a target because it gives the simulator a real purpose beyond reproducing an existing computer.

You could use the simulator to explore different TS3068 designs before deciding which ones are worth implementing in physical hardware.

# **18. Final architectural decisions**

These are the decisions I'd establish before development begins.

| Decision             | Selection                              |
| -------------------- | -------------------------------------- |
| Product              | Full hardware simulator                |
| Platform             | Browser                                |
| UI                   | React / TypeScript                     |
| Emulation            | Rust / WebAssembly                     |
| CPU                  | Independent replaceable device         |
| Memory               | Modular banking and MMU                |
| ULA                  | Independently replaceable              |
| Sound                | Independently replaceable              |
| Timing               | Master-tick scheduler                  |
| Hardware definitions | Versioned JSON                         |
| Machine persistence  | IndexedDB                              |
| Rendering            | Canvas, with WebGL available           |
| Execution            | Web Worker                             |
| Reference machine    | Original TS2068                        |
| Qualification        | ZEsarUX comparison and automated tests |

## **19. What I would build first**

My recommendation is to make the first milestone visually impressive, but technically meaningful.

The first working version should have:

1. A recognizable TS2068 motherboard.

2. Actual selectable CPU, ULA, RAM, ROM and sound components.

3. A working component replacement system.

4. An architecture diagram that changes when hardware changes.

5. A live memory map.

6. A machine configuration that can be saved and reopened.

7. The beginnings of the actual emulation engine.

I would not spend months creating a beautiful motherboard illustration before the underlying hardware configuration system exists.

The visual representation should be driven by real component definitions from the beginning.

**One additional design principle:** Don't make the TS2068 hardware architecture the limit of the simulator. Make it the first supported motherboard. Eventually, the same platform should be able to simulate entirely different Z80-based computers.

## **20. Primary technical references**

These should be included in the project's documentation and used during development.

- [Timex Sinclair 2068 Technical Manual (PDF)](https://www.retromaniek.pl/wp-content/uploads/2019/09/Timex-Sinclair-2068-Technical-Manual-best.pdf?utm_source=chatgpt.com) — primary hardware documentation.

- [MAME Memory Architecture](https://docs.mamedev.org/techspecs/memory.html?utm_source=chatgpt.com) — useful reference for device-oriented memory and bus design.

- [Timex/Sinclair Hardware Archive](https://www.timexsinclair.com/computers/timex-sinclair-2068/hardware/?utm_source=chatgpt.com) — historical expansion hardware.

- [Timex/Sinclair 2068 Technical Resources](https://www.timexsinclair.com/computers/timex-sinclair-2068/index.html?utm_source=chatgpt.com) — manuals, ROM and system documentation.

**My overall recommendation:** Treat this as a new open-ended hardware simulation platform, not a fork of an existing emulator. Reuse proven CPU and emulation technology where appropriate, but own the TS2068 machine model, component registry, configuration system and visual designer.

That gives you a foundation for the original 2068, your proposed TS3068, and potentially an entire family of experimental Sinclair-compatible computers.
