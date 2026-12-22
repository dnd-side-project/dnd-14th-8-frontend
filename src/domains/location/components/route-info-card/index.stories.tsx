import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";
import { RouteInfoCard } from ".";

const meta = {
  title: "domains/location/RouteInfoCard",
  component: RouteInfoCard,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div className="w-[161px]">
        <Story />
      </div>
    ),
  ],
  args: { onClick: fn() },
} satisfies Meta<typeof RouteInfoCard>;

export default meta;

type Story = StoryObj<typeof meta>;

const TRANSIT_DETAILS = [
  { label: "환승", value: "2회" },
  { label: "교통비", value: "1,550원" },
];

const DRIVING_DETAILS = [
  { label: "택시비", value: "약 21,000원" },
  { label: "통행료", value: "0원" },
];

export const TransitSelected: Story = {
  args: {
    mode: "transit",
    durationMinutes: 70,
    details: TRANSIT_DETAILS,
    selected: true,
  },
};

export const Transit: Story = {
  args: { mode: "transit", durationMinutes: 70, details: TRANSIT_DETAILS },
};

export const DrivingSelected: Story = {
  args: {
    mode: "driving",
    durationMinutes: 59,
    details: DRIVING_DETAILS,
    selected: true,
  },
};

export const Driving: Story = {
  args: { mode: "driving", durationMinutes: 59, details: DRIVING_DETAILS },
};
