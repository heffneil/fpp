<h3>Controller Home</h3>
<p>This page looks after the lights plugged into this device. Every other FPP page is behind <b>All FPP pages</b>. You see it when <b>Device Role</b> is set to <b>Controller</b> and this device is in Remote mode, where it plays in sync with a show player.</p>

<h4>Ports</h4>
<ul>
    <li><b>Top of the page</b>: whether any port needs attention, which show player this controller follows, and what it is playing. Warnings, and settings that need a restart or reboot, show up above it.</li>
    <li><b>The tiles</b>: every port with the prop on it and the power it draws, or its number of pixels when the board doesn't measure power. Click one for the details.</li>
    <li><b>Fuse tripped</b>: the port shut off to protect itself. Look for water or a damaged wire, then use <b>Turn port back on</b>. <b>Turned off</b> means the port was switched off and has no fault.</li>
    <li><b>Pixels short</b>: the last count found fewer pixels than are set up. The details say after which pixel to look.</li>
    <li><b>Test this port</b>: shows one color on that port only, while the other ports keep playing the show. Press the same color again to end it.</li>
    <li><b>Test all ports</b>: every port goes red, green, then blue, over the show. A test also ends when you leave the page.</li>
    <li><b>Count pixels</b>: lights the pixels one by one and measures the power they draw, which stops the show on this controller while it runs. Only boards that measure power have it.</li>
</ul>
<p>What a port can tell depends on the board. Many have no fuses or power sensors, and then the page shows what is set up and nothing about how it is doing.</p>

<h4>Outputs</h4>
<p>What is plugged into each port: the prop's name, its number of pixels, its brightness, and the first channel it uses. The first channel has to match your xLights layout. If xLights sends its setup to this controller, it replaces what you enter here. Nothing changes until you press <b>Save changes</b>. Color order, gamma, grouping and everything else about a port are on the <b>Channel Outputs</b> page, which the button below the table opens.</p>

<h4>Sequences</h4>
<p>This controller plays its own copy of each song. The list compares the songs on it with the ones in the show player's schedule, or in all its playlists when nothing is scheduled. Send a song that is <b>Missing here</b> from xLights with FPP Connect, or upload it in the File Manager. The list can't be read while the show player is off, or when its pages ask for a password.</p>

<h4>Settings</h4>
<ul>
    <li><b>Name</b>: what this controller is called on your network. <b>Change</b> opens the Network page.</li>
    <li><b>Appearance</b>: the dark or the light look, for everyone who opens this device. <b>Automatic</b> follows each phone or computer.</li>
    <li><b>Device Role</b>: what this device is for.</li>
    <li><b>When a fuse trips</b>: whether FPP turns the port back on by itself, and how often it tries. Only shown when the board has fuses. This is the same setting as <b>eFuse Retry Count</b> in Settings, Input/Output.</li>
    <li><b>Network</b>, <b>Updates</b>, <b>Backup</b> and <b>Restart FPP</b>.</li>
</ul>
