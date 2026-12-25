// A small, fictional repository. Its broken targets are intentional.
export function exampleProject() {
  return new Map(Object.entries({
    'README.md': `# Harbor Kit
A practical handbook for small sailing crews.

![Cover](assets/cover.png)

## Getting started
Read the [Quick start](docs/Quickstart.md) before your first sail.
See the [packing list](docs/kit.md) and [route planner](docs/routes.md).
Read about [signals](docs/radio.md#signals) and [crew roles](docs/crew.md).
Keep the [safety guide](docs/safety.md) close by.

## On the water
Use the [tide table](docs/tides.md) for your departure window.
Find the [harbor map](images/chart.svg) and [weather log](docs/weather.md).
See [OpenStreetMap](https://www.openstreetmap.org/).`,
    'docs/crew.md': `# Crew roles
## Skipper
Check the [route](routes.md) and the [weather](weather.md).
## Lookout
Memorize [the signals](radio.md#signals) and keep [safety gear](safety.md) ready.`,
    'docs/kit.md': `# Packing list
Review the [safety guide](safety.md#checklst) and [radio setup](radio.md).
Check each item with your [skipper](crew.md#skipper).
See the [full handbook](../README.md).`,
    'docs/quickstart.md': `# Quick start
Meet your [crew](crew.md), pack your [kit](kit.md) and plot a [route](routes.md).
Watch the [orientation video](../media/briefing.mp4).
Review [topics](../README.md#getting-started).`,
    'docs/radio.md': `# Radio
## Signals
Follow the [checklist](safety.md#checklist) and alert [the crew](crew.md).
Read [the guide](quickstart.md) before calling.
Reference [ITU](https://www.itu.int/).`,
    'docs/routes.md': `# Route planner
Check [weather](weather.md) and [tides](tides.md).
![Chart](../assets/chart.svg)
Take a copy of the [kit list](kit.md).`,
    'docs/safety.md': `# Safety guide
## Checklist
Check [radio](radio.md), [roles](crew.md), [tides](tides.md) and [gear](Kit.md).
Return to the [handbook](../README.md).`,
    'docs/tides.md': `# Tide table
Plan your [route](routes.md), check [weather](weather.md).
Consult [NOAA](https://tidesandcurrents.noaa.gov/).`,
    'docs/weather.md': `# Weather log
## Logs
Confirm the [tide table](tides.md), then tell [the lookout](crew.md#lookout).
[Home](../README.md)`,
    'assets/chart.svg': null,
    'assets/cover.png': null
  }));
}
