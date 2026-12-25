## Purpose

Shows which graphics card can run the local models.

## ADDED Requirements

### Requirement: Graphics card on the startup screen
In a terminal, when a model is a file, the startup screen SHALL show each graphics card that `llama-server` reports, with its
name and memory, and a logo for NVIDIA and AMD.

#### Scenario: NVIDIA card
- **WHEN** `llama-server` reports an NVIDIA card
- **THEN** the green NVIDIA logo appears beside the name and the memory, as tall as those two lines

#### Scenario: Other card
- **WHEN** the card is from another maker
- **THEN** its name and memory appear without a logo

#### Scenario: No card
- **WHEN** `llama-server` reports no card
- **THEN** the screen says that the processor is used

### Requirement: The display never gets in the way
Yeti SHALL start as usual when the cards cannot be read, and SHALL then show nothing about them.

#### Scenario: No answer
- **WHEN** `llama-server` does not answer within 3 seconds, or does not know the question
- **THEN** the startup screen appears without a card

#### Scenario: No model file
- **WHEN** no model is a file, or the output is not a terminal
- **THEN** Yeti does not look for cards
