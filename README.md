# Place Value Visualizer

[![Place Value Visualizer](1234.png)](https://camelcasesensitive.github.io/Place-Value-Blocks/)

An interactive 3D tool for exploring how numbers are constructed in different number systems.

Instead of treating place value as an abstract rule about digits, the visualizer builds numbers out of unit cubes, organizing them into progressively larger groups. As the number changes, the relationship between digits, powers, and physical quantities becomes visible.

Built with JavaScript and p5.js (WEBGL).

## How it works

In base 10, ten ones form a ten, ten tens form a hundred, and ten hundreds form a thousand. The visualizer represents these groupings as:

| Place | Value in base 10 | Shape |
| --- | ---: | --- |
| Ones | 1 | Unit cube |
| Tens | 10 | Rod |
| Hundreds | 100 | Square plate |
| Thousands | 1,000 | Large cube |

The same pattern repeats at higher powers. In any base `b`, a rod contains `b` units, a plate contains `b²` units, and a cube contains `b³` units.

For example, the number **1,234** in base 10 is represented by one thousand-cube, two hundred-plates, three ten-rods, and four individual unit cubes:

```
1 × 1,000 + 2 × 100 + 3 × 10 + 4 × 1 = 1,234
```

Changing the base changes how the same quantity is grouped, not the quantity itself.

## Features

- Interactive, color-coded 3D place-value blocks.
- Adjustable number base from 2 to 16.
- Decimal input and its equivalent representation in the selected base.
- Automatic grouping into rods, plates, cubes, and higher-order structures.
- Adjustable spacing between groups.
- Rotatable and zoomable 3D view.
- Surface grid lines that make individual units visible within larger shapes.

## Controls

| Control | Action |
| --- | --- |
| Number input | Set the quantity in decimal (base 10) |
| Base input | Select a number base |
| Up / Down arrows | Increase or decrease the quantity; hold to accelerate |
| Left / Right arrows | Decrease or increase the base |
| Mouse drag | Rotate the 3D view |
| Scroll wheel | Zoom in or out |
| Gap slider | Adjust spacing between larger groupings |

## Try it in the classroom

- Set the base to 10 and increase the number from 9 to 10, 99 to 100, or 999 to 1,000. Observe how the blocks regroup.
- Compare the same quantity in bases 2, 5, and 10.
- Predict the next grouping before increasing the number.
- Connect the blocks to expanded form, exponents, and powers of the base.
- Explore why the numeral `100` represents different quantities in different bases.

The goal is to help students understand **why place value works**, rather than simply memorize the names of the places.

## Running the project

The visualizer is a p5.js sketch using its WEBGL renderer. To run the standalone sketch, paste its JavaScript into the [p5.js Web Editor](https://editor.p5js.org/) and press Run. It can also be hosted on a webpage that loads the p5.js library and the sketch.

## Implementation

The renderer recursively packs units into increasingly larger groupings. Completed rods, plates, and cubes are rendered as merged geometric primitives instead of thousands of separate unit cubes. Surface grids preserve the appearance of the individual units while reducing the number of objects that need to be rendered.

The prototype visualizes nonnegative whole numbers and limits the represented quantity for rendering performance. It is intended as a visual exploration tool rather than an arbitrary-precision number calculator.

---

Created by Ryan Gilmour.
