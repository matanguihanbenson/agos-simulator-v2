# AGOS Simulator Changelog

## Recent Updates

### Movement & Boundary Improvements

#### Water Boundaries Added
- **Issue**: Bot could move onto land/riverbanks
- **Fix**: Added water boundaries with 15% margins on each side (70% water area)
- **Implementation**:
  - `Environment.isInWater()` - Check if position is in water
  - `Environment.clampToWater()` - Constrain position to water boundaries
  - Trash now only spawns in water areas
  - Boat position is clamped to water on every movement update

#### Collection During Deployment
- **Issue**: Bot didn't collect trash while moving to cleaning area
- **Fix**: Enabled detection and collection during DEPLOYING status
- **Benefit**: More efficient trash collection from the moment the boat starts

#### Realistic Movement for Map Tracking
- **Issue**: Position updates were too infrequent, causing jumpy movement on map apps
- **Fix**: 
  - Increased simulation tick rate from 200ms to 50ms (4x faster updates)
  - Frontend polls state every 50ms instead of 200ms
  - Movement appears smooth on map tracking apps even at high speeds
  
#### Configurable Boat Speed
- **Added**: Speed control slider in UI (0.5 - 15 m/s)
- **Added**: API endpoints for speed control:
  - `POST /api/boat/speed` - Set boat speed
  - `GET /api/boat/speed` - Get current speed
- **Default**: 5 m/s (realistic for autonomous water vehicles)
- **Speed display**: Added to HUD showing current boat speed

### Technical Details

**Files Modified**:
- `src/environment.ts` - Water boundary logic
- `src/simulator.ts` - Movement constraints, collection logic, configurable speed
- `src/server.ts` - Speed control API endpoints
- `public/game.js` - UI updates, speed control, faster polling
- `public/index.html` - Speed slider and display

**Key Constants**:
- `SIM_TICK_MS`: 50ms (was 200ms)
- `DEFAULT_BOAT_SPEED_MPS`: 5 m/s (configurable)
- Water area: 70% of environment width
- Bank margins: 15% on each side

